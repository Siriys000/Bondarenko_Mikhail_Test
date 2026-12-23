from __future__ import annotations

import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "data" / "analytics.db"

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE,
    sku         TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS receipts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_date  TEXT NOT NULL, -- YYYY-MM-DD
    product_id    INTEGER NOT NULL REFERENCES products(id),
    quantity      INTEGER NOT NULL CHECK (quantity > 0),
    remaining_qty INTEGER NOT NULL CHECK (remaining_qty >= 0),
    unit_cost     REAL NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS sales (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_date   TEXT NOT NULL, -- YYYY-MM-DD
    marketplace TEXT NOT NULL,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    quantity    INTEGER NOT NULL CHECK (quantity > 0),
    unit_price  REAL NOT NULL CHECK (unit_price >= 0)
);

CREATE TABLE IF NOT EXISTS expenses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id     INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    category    TEXT NOT NULL CHECK (category IN ('commission', 'logistics', 'ads')),
    amount      REAL NOT NULL CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS fifo_allocations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id     INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    receipt_id  INTEGER REFERENCES receipts(id) ON DELETE CASCADE,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    quantity    INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost   REAL NOT NULL CHECK (unit_cost >= 0),
    total_cost  REAL NOT NULL CHECK (total_cost >= 0),
    is_shortage INTEGER NOT NULL DEFAULT 0 CHECK (is_shortage IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_receipts_product_date ON receipts (product_id, receipt_date, id);
CREATE INDEX IF NOT EXISTS idx_sales_product_date ON sales (product_id, sale_date, id);
CREATE INDEX IF NOT EXISTS idx_expenses_sale ON expenses (sale_id);
CREATE INDEX IF NOT EXISTS idx_fifo_sale ON fifo_allocations (sale_id);
CREATE INDEX IF NOT EXISTS idx_fifo_receipt ON fifo_allocations (receipt_id);
"""


def get_connection(db_path: Path | str = DEFAULT_DB_PATH) -> sqlite3.Connection:
    path_str = str(db_path)
    if path_str != ":memory:":
        Path(path_str).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path_str, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(conn: sqlite3.Connection, seed: bool = True) -> None:
    conn.executescript(SCHEMA_SQL)
    if seed:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()
        if row["cnt"] == 0:
            seed_demo_data(conn)


def reset_to_seed(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        DELETE FROM fifo_allocations;
        DELETE FROM expenses;
        DELETE FROM sales;
        DELETE FROM receipts;
        DELETE FROM products;
        DELETE FROM sqlite_sequence;
        """
    )
    seed_demo_data(conn)


def seed_demo_data(conn: sqlite3.Connection) -> None:
    """Заполняет БД тестовыми данными из Задания №2 и запускает расчёт FIFO."""
    from .fifo import recalculate_fifo

    products = [
        ("Товар А", "SKU-A"),
        ("Товар Б", "SKU-B"),
    ]
    conn.executemany("INSERT INTO products (name, sku) VALUES (?, ?)", products)
    product_ids = {
        row["name"]: row["id"]
        for row in conn.execute("SELECT id, name FROM products").fetchall()
    }

    receipts = [
        ("2026-12-01", product_ids["Товар А"], 1, 1, 800.0),
        ("2026-12-03", product_ids["Товар А"], 3, 3, 1000.0),
        ("2026-12-04", product_ids["Товар Б"], 5, 5, 600.0),
    ]
    conn.executemany(
        """
        INSERT INTO receipts (receipt_date, product_id, quantity, remaining_qty, unit_cost)
        VALUES (?, ?, ?, ?, ?)
        """,
        receipts,
    )

    sales_with_expenses = [
        ("2026-12-05", "Ozon", product_ids["Товар А"], 2, 1500.0, 300.0, 100.0, 150.0),
        ("2026-12-06", "WB", product_ids["Товар А"], 1, 1500.0, 150.0, 50.0, 100.0),
        ("2026-12-07", "Ozon", product_ids["Товар Б"], 2, 1200.0, 240.0, 120.0, 80.0),
    ]
    for sale_date, mp, pid, qty, price, comm, logi, ads in sales_with_expenses:
        cur = conn.execute(
            """
            INSERT INTO sales (sale_date, marketplace, product_id, quantity, unit_price)
            VALUES (?, ?, ?, ?, ?)
            """,
            (sale_date, mp, pid, qty, price),
        )
        sale_id = cur.lastrowid
        conn.executemany(
            "INSERT INTO expenses (sale_id, category, amount) VALUES (?, ?, ?)",
            [
                (sale_id, "commission", comm),
                (sale_id, "logistics", logi),
                (sale_id, "ads", ads),
            ],
        )

    conn.commit()
    recalculate_fifo(conn)
