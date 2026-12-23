from __future__ import annotations

import sqlite3
from dataclasses import dataclass


@dataclass
class _LotState:
    receipt_id: int
    receipt_date: str
    unit_cost: float
    remaining_qty: int


def recalculate_fifo(conn: sqlite3.Connection) -> None:
    """
    Детерминированный пересчёт себестоимости FIFO по всей истории операций.

    - Партии каждого товара сортируются по (receipt_date ASC, id ASC).
    - Продажи каждого товара сортируются по (sale_date ASC, id ASC).
    - Списываются самые ранние партии с receipt_date <= sale_date.
    - При нехватке остатка на дату продажи фиксируется is_shortage = 1 с фолбэк-ценой.
    """
    conn.execute("DELETE FROM fifo_allocations")

    receipts_rows = conn.execute(
        """
        SELECT id, product_id, receipt_date, quantity, unit_cost
        FROM receipts
        ORDER BY product_id ASC, receipt_date ASC, id ASC
        """
    ).fetchall()

    lots_by_product: dict[int, list[_LotState]] = {}
    for row in receipts_rows:
        lots_by_product.setdefault(row["product_id"], []).append(
            _LotState(
                receipt_id=row["id"],
                receipt_date=row["receipt_date"],
                unit_cost=float(row["unit_cost"]),
                remaining_qty=int(row["quantity"]),
            )
        )

    sales_rows = conn.execute(
        """
        SELECT id, product_id, sale_date, quantity
        FROM sales
        ORDER BY product_id ASC, sale_date ASC, id ASC
        """
    ).fetchall()

    allocations_to_insert: list[tuple[int, int | None, int, int, float, float, int]] = []

    for sale in sales_rows:
        sale_id = int(sale["id"])
        product_id = int(sale["product_id"])
        sale_date = str(sale["sale_date"])
        qty_needed = int(sale["quantity"])

        product_lots = lots_by_product.get(product_id, [])
        for lot in product_lots:
            if qty_needed <= 0:
                break
            if lot.remaining_qty <= 0 or lot.receipt_date > sale_date:
                continue

            take = min(qty_needed, lot.remaining_qty)
            lot.remaining_qty -= take
            qty_needed -= take
            allocations_to_insert.append(
                (
                    sale_id,
                    lot.receipt_id,
                    product_id,
                    take,
                    lot.unit_cost,
                    round(take * lot.unit_cost, 2),
                    0,
                )
            )

        if qty_needed > 0:
            eligible_lots = [l for l in product_lots if l.receipt_date <= sale_date]
            fallback_cost = (
                eligible_lots[-1].unit_cost
                if eligible_lots
                else (product_lots[-1].unit_cost if product_lots else 0.0)
            )
            allocations_to_insert.append(
                (
                    sale_id,
                    None,
                    product_id,
                    qty_needed,
                    fallback_cost,
                    round(qty_needed * fallback_cost, 2),
                    1,
                )
            )

    if allocations_to_insert:
        conn.executemany(
            """
            INSERT INTO fifo_allocations
                (sale_id, receipt_id, product_id, quantity, unit_cost, total_cost, is_shortage)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            allocations_to_insert,
        )

    remaining_updates = [
        (lot.remaining_qty, lot.receipt_id)
        for lots in lots_by_product.values()
        for lot in lots
    ]
    if remaining_updates:
        conn.executemany(
            "UPDATE receipts SET remaining_qty = ? WHERE id = ?",
            remaining_updates,
        )

    conn.commit()
