from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import httpx

# Добавляем корень task2 в sys.path для прямого запуска pytest из корня репозитория
TASK2_DIR = Path(__file__).resolve().parent.parent
if str(TASK2_DIR) not in sys.path:
    sys.path.insert(0, str(TASK2_DIR))

from app.analytics import add_receipt, add_sale, get_dashboard_data  # noqa: E402
from app.database import get_connection, init_db  # noqa: E402
from app.main import create_app  # noqa: E402


def _make_seeded_conn():
    conn = get_connection(":memory:")
    init_db(conn, seed=True)
    return conn


def test_seed_data_fifo_and_kpis():
    conn = _make_seeded_conn()
    try:
        data = get_dashboard_data(conn)
        kpis = data["kpis"]

        assert kpis["revenue"] == 6900.0
        assert kpis["cogs_fifo"] == 4000.0
        assert kpis["expenses"] == 1290.0
        assert kpis["profit"] == 1610.0
        assert kpis["margin_pct"] == 23.33
        assert kpis["inventory_qty"] == 4
        assert kpis["inventory_value"] == 2800.0
        assert kpis["shortage_sales_count"] == 0

        # Проверка детализации FIFO по каждой сделке
        sales = data["sales"]
        assert len(sales) == 3

        # 05.12 Ozon Товар А (2 шт.): 1*800 + 1*1000 = 1800
        assert sales[0]["cogs_fifo"] == 1800.0
        assert sales[0]["profit"] == 650.0
        assert [(a["quantity"], a["unit_cost"]) for a in sales[0]["fifo_allocations"]] == [
            (1, 800.0),
            (1, 1000.0),
        ]

        # 06.12 WB Товар А (1 шт.): 1*1000 = 1000
        assert sales[1]["cogs_fifo"] == 1000.0
        assert sales[1]["profit"] == 200.0

        # 07.12 Ozon Товар Б (2 шт.): 2*600 = 1200
        assert sales[2]["cogs_fifo"] == 1200.0
        assert sales[2]["profit"] == 760.0

        # Проверка отчётного SQL-запроса (pnl_matrix)
        pnl_map = {(r["marketplace"], r["product_name"]): r for r in data["pnl_matrix"]}
        assert pnl_map[("Ozon", "Товар Б")]["profit"] == 760.0
        assert pnl_map[("Ozon", "Товар А")]["profit"] == 650.0
        assert pnl_map[("WB", "Товар А")]["profit"] == 200.0
    finally:
        conn.close()


def test_period_filter_preserves_fifo_and_as_of_inventory():
    conn = _make_seeded_conn()
    try:
        # Фильтр 06.12..07.12: FIFO для WB 06.12 всё равно использует партию 03.12 (1000 ₽)
        tail = get_dashboard_data(conn, date_from="2026-12-06", date_to="2026-12-07")
        assert tail["kpis"]["revenue"] == 3900.0
        assert tail["kpis"]["cogs_fifo"] == 2200.0
        assert tail["kpis"]["expenses"] == 740.0
        assert tail["kpis"]["profit"] == 960.0

        # Фильтр 01.12..05.12: остаток на конец 05.12 = 2 шт. Товара А (2000 ₽) + 5 шт. Товара Б (3000 ₽)
        head = get_dashboard_data(conn, date_from="2026-12-01", date_to="2026-12-05")
        assert head["kpis"]["inventory_qty"] == 7
        assert head["kpis"]["inventory_value"] == 5000.0
    finally:
        conn.close()


def test_retroactive_receipt_recalculates_fifo():
    conn = _make_seeded_conn()
    try:
        # Добавляем поступление Товара А задним числом (02.12): 2 шт. по 700 ₽
        add_receipt(
            conn,
            receipt_date="2026-12-02",
            product_name="Товар А",
            quantity=2,
            unit_cost=700.0,
        )
        data = get_dashboard_data(conn)
        sales = data["sales"]

        # 05.12: 1*800 (01.12) + 1*700 (02.12) = 1500 вместо 1800
        assert sales[0]["cogs_fifo"] == 1500.0
        # 06.12: 1*700 (02.12) = 700 вместо 1000
        assert sales[1]["cogs_fifo"] == 700.0

        # Общий COGS уменьшился на 600 ₽ (с 4000 до 3400), прибыль выросла до 2210 ₽
        assert data["kpis"]["cogs_fifo"] == 3400.0
        assert data["kpis"]["profit"] == 2210.0
        assert data["kpis"]["inventory_qty"] == 6
        assert data["kpis"]["inventory_value"] == 4800.0
    finally:
        conn.close()


def test_add_sale_and_shortage_flag():
    conn = _make_seeded_conn()
    try:
        # У Товара А остался 1 шт., продаём 3 шт. — 2 шт. уйдут в дефицит (shortage)
        add_sale(
            conn,
            sale_date="2026-12-08",
            marketplace="WB",
            product_name="Товар А",
            quantity=3,
            unit_price=1500.0,
            commission=450.0,
            logistics=150.0,
            ads=200.0,
        )
        data = get_dashboard_data(conn)
        assert data["kpis"]["shortage_sales_count"] == 1
        last_sale = data["sales"][-1]
        assert last_sale["has_shortage"] is True
        assert last_sale["cogs_fifo"] == 3000.0  # 1*1000 + 2*1000 (fallback)
    finally:
        conn.close()


def test_fastapi_endpoints_flow():
    app = create_app(":memory:")

    async def _run() -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            html_res = await client.get("/")
            assert html_res.status_code == 200
            assert "EXPIM Analytics" in html_res.text

            dash_res = await client.get("/api/dashboard")
            assert dash_res.status_code == 200
            assert dash_res.json()["kpis"]["profit"] == 1610.0

            rec_res = await client.post(
                "/api/receipts",
                json={
                    "receipt_date": "2026-12-08",
                    "product_name": "Товар А",
                    "quantity": 2,
                    "unit_cost": 900.0,
                },
            )
            assert rec_res.status_code == 201
            assert rec_res.json()["dashboard"]["kpis"]["inventory_qty"] == 6
            assert rec_res.json()["dashboard"]["kpis"]["inventory_value"] == 4600.0

            sale_res = await client.post(
                "/api/sales",
                json={
                    "sale_date": "2026-12-09",
                    "marketplace": "Ozon",
                    "product_name": "Товар А",
                    "quantity": 2,
                    "unit_price": 1600.0,
                    "commission": 320.0,
                    "logistics": 100.0,
                    "ads": 120.0,
                },
            )
            assert sale_res.status_code == 201
            # Списаны 1*1000 (от 03.12) + 1*900 (от 08.12) = 1900; остаток Товара А: 1*900 = 900
            last_sale = sale_res.json()["dashboard"]["sales"][-1]
            assert last_sale["cogs_fifo"] == 1900.0
            assert last_sale["profit"] == 760.0

            reset_res = await client.post("/api/reset")
            assert reset_res.status_code == 200
            assert reset_res.json()["dashboard"]["kpis"]["profit"] == 1610.0

    asyncio.run(_run())
