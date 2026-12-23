-- =============================================================================
-- Отчётный SQL-запрос: Управленческий P&L по товарам и маркетплейсам
-- =============================================================================
-- Параметры: :date_from (YYYY-MM-DD или NULL), :date_to (YYYY-MM-DD или NULL)
-- Используется напрямую в аналитическом сервисе (task2/app/analytics.py)
-- =============================================================================

WITH filtered_sales AS (
    SELECT
        s.id,
        s.sale_date,
        s.marketplace,
        s.product_id,
        p.name AS product_name,
        s.quantity,
        s.unit_price,
        ROUND(s.quantity * s.unit_price, 2) AS revenue
    FROM sales s
    JOIN products p ON p.id = s.product_id
    WHERE (:date_from IS NULL OR s.sale_date >= :date_from)
      AND (:date_to   IS NULL OR s.sale_date <= :date_to)
),
cogs_by_sale AS (
    SELECT
        fa.sale_id,
        ROUND(SUM(fa.total_cost), 2) AS cogs_fifo,
        MAX(fa.is_shortage)          AS has_shortage
    FROM fifo_allocations fa
    GROUP BY fa.sale_id
),
expenses_by_sale AS (
    SELECT
        e.sale_id,
        ROUND(SUM(CASE WHEN e.category = 'commission' THEN e.amount ELSE 0 END), 2) AS commission,
        ROUND(SUM(CASE WHEN e.category = 'logistics'  THEN e.amount ELSE 0 END), 2) AS logistics,
        ROUND(SUM(CASE WHEN e.category = 'ads'        THEN e.amount ELSE 0 END), 2) AS ads,
        ROUND(SUM(e.amount), 2)                                                     AS total_expenses
    FROM expenses e
    GROUP BY e.sale_id
)
SELECT
    fs.marketplace,
    fs.product_name,
    COUNT(fs.id)                                                 AS sales_count,
    SUM(fs.quantity)                                             AS units_sold,
    ROUND(SUM(fs.revenue), 2)                                    AS revenue,
    ROUND(SUM(COALESCE(c.cogs_fifo, 0)), 2)                      AS cogs_fifo,
    ROUND(SUM(COALESCE(ex.commission, 0)), 2)                    AS commission,
    ROUND(SUM(COALESCE(ex.logistics, 0)), 2)                     AS logistics,
    ROUND(SUM(COALESCE(ex.ads, 0)), 2)                           AS ads,
    ROUND(SUM(COALESCE(ex.total_expenses, 0)), 2)                AS total_expenses,
    ROUND(
        SUM(fs.revenue)
        - SUM(COALESCE(c.cogs_fifo, 0))
        - SUM(COALESCE(ex.total_expenses, 0)),
        2
    )                                                            AS profit,
    CASE
        WHEN SUM(fs.revenue) > 0 THEN
            ROUND(
                (
                    SUM(fs.revenue)
                    - SUM(COALESCE(c.cogs_fifo, 0))
                    - SUM(COALESCE(ex.total_expenses, 0))
                ) * 100.0 / SUM(fs.revenue),
                2
            )
        ELSE 0.0
    END                                                          AS margin_pct
FROM filtered_sales fs
LEFT JOIN cogs_by_sale     c  ON c.sale_id  = fs.id
LEFT JOIN expenses_by_sale ex ON ex.sale_id = fs.id
GROUP BY fs.marketplace, fs.product_name
ORDER BY profit DESC, revenue DESC;
