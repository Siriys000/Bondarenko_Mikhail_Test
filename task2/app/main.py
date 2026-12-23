from __future__ import annotations

import threading
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from .analytics import add_receipt, add_sale, get_dashboard_data
from .database import DEFAULT_DB_PATH, get_connection, init_db, reset_to_seed

STATIC_INDEX_PATH = Path(__file__).resolve().parent / "static" / "index.html"


class ReceiptCreate(BaseModel):
    receipt_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    product_name: str = Field(..., min_length=1, max_length=120)
    quantity: int = Field(..., gt=0)
    unit_cost: float = Field(..., ge=0)


class SaleCreate(BaseModel):
    sale_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    marketplace: str = Field(..., min_length=1, max_length=64)
    product_name: str = Field(..., min_length=1, max_length=120)
    quantity: int = Field(..., gt=0)
    unit_price: float = Field(..., ge=0)
    commission: float = Field(0.0, ge=0)
    logistics: float = Field(0.0, ge=0)
    ads: float = Field(0.0, ge=0)


def create_app(db_path: Path | str = DEFAULT_DB_PATH) -> FastAPI:
    app = FastAPI(
        title="EXPIM Management Analytics Prototype",
        description="Внутренняя система управленческой аналитики (FIFO + P&L по маркетплейсам)",
        version="0.1.0",
    )

    is_memory = str(db_path) == ":memory:"
    lock = threading.Lock()
    shared_conn = get_connection(db_path) if is_memory else None
    if is_memory:
        assert shared_conn is not None
        init_db(shared_conn, seed=True)
    else:
        conn = get_connection(db_path)
        try:
            init_db(conn, seed=True)
        finally:
            conn.close()

    def _run_with_conn(fn):
        with lock:
            if is_memory:
                assert shared_conn is not None
                return fn(shared_conn)
            conn = get_connection(db_path)
            try:
                return fn(conn)
            finally:
                conn.close()

    @app.get("/", response_class=HTMLResponse)
    async def index() -> HTMLResponse:
        if not STATIC_INDEX_PATH.exists():
            raise HTTPException(status_code=404, detail="UI не найден")
        return HTMLResponse(content=STATIC_INDEX_PATH.read_text(encoding="utf-8"))

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/dashboard")
    async def dashboard(
        date_from: Annotated[str | None, Query()] = None,
        date_to: Annotated[str | None, Query()] = None,
    ):
        return _run_with_conn(lambda c: get_dashboard_data(c, date_from=date_from, date_to=date_to))

    @app.post("/api/receipts", status_code=201)
    async def create_receipt(
        payload: ReceiptCreate,
        date_from: Annotated[str | None, Query()] = None,
        date_to: Annotated[str | None, Query()] = None,
    ):
        try:
            def _op(c):
                receipt_id = add_receipt(
                    c,
                    receipt_date=payload.receipt_date,
                    product_name=payload.product_name,
                    quantity=payload.quantity,
                    unit_cost=payload.unit_cost,
                )
                return {
                    "id": receipt_id,
                    "dashboard": get_dashboard_data(c, date_from=date_from, date_to=date_to),
                }

            return _run_with_conn(_op)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/sales", status_code=201)
    async def create_sale(
        payload: SaleCreate,
        date_from: Annotated[str | None, Query()] = None,
        date_to: Annotated[str | None, Query()] = None,
    ):
        try:
            def _op(c):
                sale_id = add_sale(
                    c,
                    sale_date=payload.sale_date,
                    marketplace=payload.marketplace,
                    product_name=payload.product_name,
                    quantity=payload.quantity,
                    unit_price=payload.unit_price,
                    commission=payload.commission,
                    logistics=payload.logistics,
                    ads=payload.ads,
                )
                return {
                    "id": sale_id,
                    "dashboard": get_dashboard_data(c, date_from=date_from, date_to=date_to),
                }

            return _run_with_conn(_op)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/reset")
    async def reset_demo(
        date_from: Annotated[str | None, Query()] = None,
        date_to: Annotated[str | None, Query()] = None,
    ):
        def _op(c):
            reset_to_seed(c)
            return {"dashboard": get_dashboard_data(c, date_from=date_from, date_to=date_to)}

        return _run_with_conn(_op)

    return app


app = create_app()
