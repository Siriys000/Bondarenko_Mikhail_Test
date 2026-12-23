from __future__ import annotations

import re
import sqlite3
from pathlib import Path
from typing import Any

from .fifo import recalculate_fifo

SQL_REPORT_PATH = Path(__file__).resolve().parent.parent / "sql" / "reports.sql"


def load_pnl_report_sql() -> str:
    return SQL_REPORT_PATH.read_text(encoding="utf-8")


def _clean_date(value: str | None) -> str | None:
    if not value:
        return None
    val = value.strip()
    return val or None


def _ensure_product(conn: sqlite3.Connection, product_name: str) -> int:
    name = product_name.strip()
    if not name:
        raise ValueError("Название товара не может быть пустым")
    row = conn.execute("SELECT id FROM products WHERE name = ?", (name,)).fetchone()
    if row:
        return int(row["id"])
    slug = re.sub(r"[^A-Za-zА-Яа-я0-9]+", "-", name).strip("-").upper()[:20] or "ITEM"
    count = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
    sku = f"SKU-{count + 1}-{slug}"
    cur = conn.execute("INSERT INTO products (name, sku) VALUES (?, ?)", (name, sku))
    return int(cur.lastrowid)


def add_receipt(
    conn: sqlite3.Connection,
    *,
    receipt_date: str,
    product_name: str,
    quantity: int,
    unit_cost: float,
) -> int:
    if quantity <= 0:
        raise ValueError("Количество должно быть больше 0")
    if unit_cost < 0:
        raise ValueError("Цена закупки не может быть отрицательной")

    product_id = _ensure_product(conn, product_name)
    cur = conn.execute(
        """
        INSERT INTO receipts (receipt_date, product_id, quantity, remaining_qty, unit_cost)
        VALUES (?, ?, ?, ?, ?)
        """,
        (receipt_date.strip(), product_id, int(quantity), int(quantity), float(unit_cost)),
    )
    receipt_id = int(cur.lastrowid)
    conn.commit()
    recalculate_fifo(conn)
    return receipt_id


def add_sale(
    conn: sqlite3.Connection,
    *,
    sale_date: str,
    marketplace: str,
    product_name: str,
    quantity: int,
    unit_price: float,
    commission: float = 0.0,
    logistics: float = 0.0,
    ads: float = 0.0,
) -> int:
    if quantity <= 0:
        raise ValueError("Количество должно быть больше 0")
    if unit_price < 0:
        raise ValueError("Цена продажи не может быть отрицательной")
    if commission < 0 or logistics < 0 or ads < 0:
        raise ValueError("Расходы не могут быть отрицательными")

    mp = marketplace.strip()
    if not mp:
        raise ValueError("Площадка не может быть пустой")

    product_id = _ensure_product(conn, product_name)
    cur = conn.execute(
        """
        INSERT INTO sales (sale_date, marketplace, product_id, quantity, unit_price)
        VALUES (?, ?, ?, ?, ?)
        """,
        (sale_date.strip(), mp, product_id, int(quantity), float(unit_price)),
    )
    sale_id = int(cur.lastrowid)
    conn.executemany(
        "INSERT INTO expenses (sale_id, category, amount) VALUES (?, ?, ?)",
        [
            (sale_id, "commission", float(commission)),
            (sale_id, "logistics", float(logistics)),
            (sale_id, "ads", float(ads)),
        ],
    )
    conn.commit()
    recalculate_fifo(conn)
    return sale_id


def get_pnl_sql_report(
    conn: sqlite3.Connection,
    date_from: str | None = None,
    date_to: str | None = None,
) -> list[dict[str, Any]]:
    sql = load_pnl_report_sql()
    rows = conn.execute(
        sql, {"date_from": _clean_date(date_from), "date_to": _clean_date(date_to)}
    ).fetchall()
    return [dict(r) for r in rows]


def get_dashboard_data(
    conn: sqlite3.Connection,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict[str, Any]:
    d_from = _clean_date(date_from)
    d_to = _clean_date(date_to)
    params = {"date_from": d_from, "date_to": d_to}

    pnl_matrix = get_pnl_sql_report(conn, d_from, d_to)

    sales_rows = conn.execute(
        """
        SELECT
            s.id,
            s.sale_date,
            s.marketplace,
            s.product_id,
            p.name AS product_name,
            p.sku,
            s.quantity,
            s.unit_price,
            ROUND(s.quantity * s.unit_price, 2) AS revenue,
            ROUND(COALESCE(SUM(CASE WHEN e.category = 'commission' THEN e.amount ELSE 0 END), 0), 2) AS commission,
            ROUND(COALESCE(SUM(CASE WHEN e.category = 'logistics'  THEN e.amount ELSE 0 END), 0), 2) AS logistics,
            ROUND(COALESCE(SUM(CASE WHEN e.category = 'ads'        THEN e.amount ELSE 0 END), 0), 2) AS ads,
            ROUND(COALESCE(SUM(e.amount), 0), 2) AS total_expenses
        FROM sales s
        JOIN products p ON p.id = s.product_id
        LEFT JOIN expenses e ON e.sale_id = s.id
        WHERE (:date_from IS NULL OR s.sale_date >= :date_from)
          AND (:date_to   IS NULL OR s.sale_date <= :date_to)
        GROUP BY s.id
        ORDER BY s.sale_date ASC, s.id ASC
        """,
        params,
    ).fetchall()

    alloc_rows = conn.execute(
        """
        SELECT
            fa.sale_id,
            fa.receipt_id,
            r.receipt_date,
            fa.quantity,
            fa.unit_cost,
            fa.total_cost,
            fa.is_shortage
        FROM fifo_allocations fa
        LEFT JOIN receipts r ON r.id = fa.receipt_id
        ORDER BY fa.sale_id ASC, fa.id ASC
        """
    ).fetchall()

    allocs_by_sale: dict[int, list[dict[str, Any]]] = {}
    for a in alloc_rows:
        allocs_by_sale.setdefault(int(a["sale_id"]), []).append(
            {
                "receipt_id": a["receipt_id"],
                "receipt_date": a["receipt_date"],
                "quantity": int(a["quantity"]),
                "unit_cost": float(a["unit_cost"]),
                "total_cost": float(a["total_cost"]),
                "is_shortage": bool(a["is_shortage"]),
            }
        )

    sales_list: list[dict[str, Any]] = []
    for s in sales_rows:
        sale_id = int(s["id"])
        allocs = allocs_by_sale.get(sale_id, [])
        cogs = round(sum(a["total_cost"] for a in allocs), 2)
        has_shortage = any(a["is_shortage"] for a in allocs)
        revenue = float(s["revenue"])
        expenses_total = float(s["total_expenses"])
        profit = round(revenue - cogs - expenses_total, 2)
        margin_pct = round((profit / revenue) * 100.0, 2) if revenue > 0 else 0.0
        sales_list.append(
            {
                "id": sale_id,
                "sale_date": s["sale_date"],
                "marketplace": s["marketplace"],
                "product_name": s["product_name"],
                "sku": s["sku"],
                "quantity": int(s["quantity"]),
                "unit_price": float(s["unit_price"]),
                "revenue": revenue,
                "cogs_fifo": cogs,
                "commission": float(s["commission"]),
                "logistics": float(s["logistics"]),
                "ads": float(s["ads"]),
                "total_expenses": expenses_total,
                "profit": profit,
                "margin_pct": margin_pct,
                "has_shortage": has_shortage,
                "fifo_allocations": allocs,
            }
        )

    receipts_rows = conn.execute(
        """
        SELECT
            r.id,
            r.receipt_date,
            p.name AS product_name,
            p.sku,
            r.quantity,
            r.remaining_qty,
            r.unit_cost,
            ROUND(r.quantity * r.unit_cost, 2) AS total_cost
        FROM receipts r
        JOIN products p ON p.id = r.product_id
        WHERE (:date_from IS NULL OR r.receipt_date >= :date_from)
          AND (:date_to   IS NULL OR r.receipt_date <= :date_to)
        ORDER BY r.receipt_date ASC, r.id ASC
        """,
        params,
    ).fetchall()
    receipts_list = [dict(r) for r in receipts_rows]

    inventory_lot_rows = conn.execute(
        """
        SELECT
            r.id AS receipt_id,
            r.receipt_date,
            p.id AS product_id,
            p.name AS product_name,
            p.sku,
            r.quantity AS initial_qty,
            r.unit_cost,
            r.quantity - COALESCE((
                SELECT SUM(fa.quantity)
                FROM fifo_allocations fa
                JOIN sales s ON s.id = fa.sale_id
                WHERE fa.receipt_id = r.id
                  AND (:date_to IS NULL OR s.sale_date <= :date_to)
            ), 0) AS remaining_qty_as_of
        FROM receipts r
        JOIN products p ON p.id = r.product_id
        WHERE (:date_to IS NULL OR r.receipt_date <= :date_to)
        ORDER BY p.name ASC, r.receipt_date ASC, r.id ASC
        """,
        {"date_to": d_to},
    ).fetchall()

    inventory_by_product: dict[str, dict[str, Any]] = {}
    for row in inventory_lot_rows:
        pname = row["product_name"]
        rem_qty = int(row["remaining_qty_as_of"])
        unit_cost = float(row["unit_cost"])
        rem_val = round(rem_qty * unit_cost, 2)
        entry = inventory_by_product.setdefault(
            pname,
            {
                "product_name": pname,
                "sku": row["sku"],
                "remaining_qty": 0,
                "inventory_value": 0.0,
                "lots": [],
            },
        )
        entry["remaining_qty"] += rem_qty
        entry["inventory_value"] = round(entry["inventory_value"] + rem_val, 2)
        entry["lots"].append(
            {
                "receipt_id": int(row["receipt_id"]),
                "receipt_date": row["receipt_date"],
                "initial_qty": int(row["initial_qty"]),
                "remaining_qty": rem_qty,
                "unit_cost": unit_cost,
                "remaining_value": rem_val,
            }
        )

    inventory_summary = list(inventory_by_product.values())
    total_inventory_qty = sum(i["remaining_qty"] for i in inventory_summary)
    total_inventory_value = round(sum(i["inventory_value"] for i in inventory_summary), 2)

    total_revenue = round(sum(s["revenue"] for s in sales_list), 2)
    total_cogs = round(sum(s["cogs_fifo"] for s in sales_list), 2)
    total_commission = round(sum(s["commission"] for s in sales_list), 2)
    total_logistics = round(sum(s["logistics"] for s in sales_list), 2)
    total_ads = round(sum(s["ads"] for s in sales_list), 2)
    total_expenses = round(total_commission + total_logistics + total_ads, 2)
    total_profit = round(total_revenue - total_cogs - total_expenses, 2)
    total_units_sold = sum(s["quantity"] for s in sales_list)
    margin_pct = round((total_profit / total_revenue) * 100.0, 2) if total_revenue > 0 else 0.0
    shortage_sales_count = sum(1 for s in sales_list if s["has_shortage"])

    by_product_map: dict[str, dict[str, Any]] = {}
    for s in sales_list:
        p = by_product_map.setdefault(
            s["product_name"],
            {
                "product_name": s["product_name"],
                "units_sold": 0,
                "revenue": 0.0,
                "cogs_fifo": 0.0,
                "total_expenses": 0.0,
                "profit": 0.0,
                "margin_pct": 0.0,
                "remaining_qty": inventory_by_product.get(s["product_name"], {}).get("remaining_qty", 0),
                "inventory_value": inventory_by_product.get(s["product_name"], {}).get("inventory_value", 0.0),
            },
        )
        p["units_sold"] += s["quantity"]
        p["revenue"] = round(p["revenue"] + s["revenue"], 2)
        p["cogs_fifo"] = round(p["cogs_fifo"] + s["cogs_fifo"], 2)
        p["total_expenses"] = round(p["total_expenses"] + s["total_expenses"], 2)
        p["profit"] = round(p["profit"] + s["profit"], 2)
    for p in by_product_map.values():
        p["margin_pct"] = round((p["profit"] / p["revenue"]) * 100.0, 2) if p["revenue"] > 0 else 0.0
    by_product = sorted(by_product_map.values(), key=lambda x: x["profit"], reverse=True)

    by_mp_map: dict[str, dict[str, Any]] = {}
    for s in sales_list:
        m = by_mp_map.setdefault(
            s["marketplace"],
            {
                "marketplace": s["marketplace"],
                "sales_count": 0,
                "units_sold": 0,
                "revenue": 0.0,
                "cogs_fifo": 0.0,
                "commission": 0.0,
                "logistics": 0.0,
                "ads": 0.0,
                "total_expenses": 0.0,
                "profit": 0.0,
                "margin_pct": 0.0,
            },
        )
        m["sales_count"] += 1
        m["units_sold"] += s["quantity"]
        m["revenue"] = round(m["revenue"] + s["revenue"], 2)
        m["cogs_fifo"] = round(m["cogs_fifo"] + s["cogs_fifo"], 2)
        m["commission"] = round(m["commission"] + s["commission"], 2)
        m["logistics"] = round(m["logistics"] + s["logistics"], 2)
        m["ads"] = round(m["ads"] + s["ads"], 2)
        m["total_expenses"] = round(m["total_expenses"] + s["total_expenses"], 2)
        m["profit"] = round(m["profit"] + s["profit"], 2)
    for m in by_mp_map.values():
        m["margin_pct"] = round((m["profit"] / m["revenue"]) * 100.0, 2) if m["revenue"] > 0 else 0.0
    by_marketplace = sorted(by_mp_map.values(), key=lambda x: x["profit"], reverse=True)

    expense_breakdown = [
        {
            "category": "commission",
            "label": "Комиссия МП",
            "amount": total_commission,
            "share_pct": round((total_commission / total_expenses) * 100.0, 1) if total_expenses > 0 else 0.0,
        },
        {
            "category": "ads",
            "label": "Реклама",
            "amount": total_ads,
            "share_pct": round((total_ads / total_expenses) * 100.0, 1) if total_expenses > 0 else 0.0,
        },
        {
            "category": "logistics",
            "label": "Логистика",
            "amount": total_logistics,
            "share_pct": round((total_logistics / total_expenses) * 100.0, 1) if total_expenses > 0 else 0.0,
        },
    ]
    expense_breakdown.sort(key=lambda x: x["amount"], reverse=True)

    all_products = [
        r["name"] for r in conn.execute("SELECT name FROM products ORDER BY name ASC").fetchall()
    ]
    date_bounds = conn.execute(
        """
        SELECT
            MIN(dt) AS min_date,
            MAX(dt) AS max_date
        FROM (
            SELECT receipt_date AS dt FROM receipts
            UNION ALL
            SELECT sale_date AS dt FROM sales
        )
        """
    ).fetchone()

    return {
        "filters": {
            "date_from": d_from,
            "date_to": d_to,
            "min_date": date_bounds["min_date"],
            "max_date": date_bounds["max_date"],
        },
        "kpis": {
            "revenue": total_revenue,
            "cogs_fifo": total_cogs,
            "expenses": total_expenses,
            "profit": total_profit,
            "margin_pct": margin_pct,
            "units_sold": total_units_sold,
            "sales_count": len(sales_list),
            "inventory_qty": total_inventory_qty,
            "inventory_value": total_inventory_value,
            "top_expense_label": expense_breakdown[0]["label"] if total_expenses > 0 else "—",
            "top_expense_amount": expense_breakdown[0]["amount"] if total_expenses > 0 else 0.0,
            "shortage_sales_count": shortage_sales_count,
        },
        "by_product": by_product,
        "by_marketplace": by_marketplace,
        "expense_breakdown": expense_breakdown,
        "inventory": inventory_summary,
        "sales": sales_list,
        "receipts": receipts_list,
        "pnl_matrix": pnl_matrix,
        "report_sql": load_pnl_report_sql(),
        "catalog_products": all_products,
    }
