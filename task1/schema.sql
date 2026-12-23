-- =============================================================================
-- EXPIM Management Analytics System — Core Database Schema (PostgreSQL 16+)
-- =============================================================================
-- Покрывает:
--   1. Единый каталог товаров и мульти-аккаунтный маппинг Ozon / Wildberries
--   2. Закупки и партионный учёт для расчёта себестоимости по FIFO
--   3. Продажи, возвраты и версионируемый регистр FIFO-аллокаций
--   4. Единый финансовый регистр (операции МП + внутренние расходы OPEX)
--   5. Слой сырых событий (Landing/Audit), управление синхронизацией и Outbox
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. КАТАЛОГ ТОВАРОВ И МАППИНГ МАРКЕТПЛЕЙСОВ
-- =============================================================================

CREATE TABLE products (
    id              BIGSERIAL PRIMARY KEY,
    internal_sku    VARCHAR(64)  NOT NULL UNIQUE,
    name            VARCHAR(255) NOT NULL,
    barcode         VARCHAR(64),
    brand           VARCHAR(128),
    category        VARCHAR(128),
    vat_rate        NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (vat_rate >= 0 AND vat_rate <= 100),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE products IS 'Эталонный внутренний каталог товаров (Master Data)';

CREATE INDEX idx_products_barcode ON products (barcode) WHERE barcode IS NOT NULL;


CREATE TABLE marketplace_accounts (
    id                  BIGSERIAL PRIMARY KEY,
    marketplace_code    VARCHAR(32)  NOT NULL CHECK (marketplace_code IN ('ozon', 'wildberries', 'yandex_market', 'megamarket', 'other')),
    account_name        VARCHAR(128) NOT NULL,
    legal_entity        VARCHAR(128),
    external_seller_id  VARCHAR(128),
    credentials_ref     VARCHAR(255), -- Ссылка на секрет в Vault / KMS, не сырой API-ключ
    is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (marketplace_code, account_name)
);

COMMENT ON TABLE marketplace_accounts IS 'Подключённые кабинеты/юрлица маркетплейсов';


CREATE TABLE marketplace_product_mappings (
    id                      BIGSERIAL PRIMARY KEY,
    marketplace_account_id  BIGINT       NOT NULL REFERENCES marketplace_accounts(id),
    product_id              BIGINT       REFERENCES products(id), -- NULL допускается для карантина неразмеченных карточек
    external_product_id     VARCHAR(128) NOT NULL, -- WB: nm_id; Ozon: product_id
    external_sku            VARCHAR(128) NOT NULL DEFAULT '', -- Ozon: sku (FBO/FBS); WB: chrt_id
    offer_id                VARCHAR(128), -- Артикул продавца (Ozon offer_id / WB vendorCode)
    external_barcode        VARCHAR(64),
    fulfillment_model       VARCHAR(16)  CHECK (fulfillment_model IN ('FBO', 'FBS', 'RFBS', 'DBS')),
    mapping_status          VARCHAR(24)  NOT NULL DEFAULT 'mapped' CHECK (mapping_status IN ('mapped', 'unmapped', 'archived')),
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (marketplace_account_id, external_product_id, external_sku),
    CHECK (
        (mapping_status = 'mapped' AND product_id IS NOT NULL)
        OR (mapping_status <> 'mapped')
    )
);

COMMENT ON TABLE marketplace_product_mappings IS 'Связь внешних идентификаторов маркетплейсов с внутренним товаром';

CREATE INDEX idx_mp_mappings_product ON marketplace_product_mappings (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX idx_mp_mappings_unmapped ON marketplace_product_mappings (marketplace_account_id) WHERE mapping_status = 'unmapped';
CREATE INDEX idx_mp_mappings_barcode ON marketplace_product_mappings (marketplace_account_id, external_barcode) WHERE external_barcode IS NOT NULL;


-- =============================================================================
-- 2. ЗАКУПКИ И СКЛАДСКИЕ ПАРТИИ (FIFO LAYERS)
-- =============================================================================

CREATE TABLE suppliers (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(255) NOT NULL,
    inn         VARCHAR(32),
    currency    CHAR(3)      NOT NULL DEFAULT 'RUB',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);


CREATE TABLE purchase_receipts (
    id                  BIGSERIAL PRIMARY KEY,
    supplier_id         BIGINT        REFERENCES suppliers(id),
    document_number     VARCHAR(64)   NOT NULL,
    receipt_date        TIMESTAMPTZ   NOT NULL,
    currency            CHAR(3)       NOT NULL DEFAULT 'RUB',
    exchange_rate       NUMERIC(14,6) NOT NULL DEFAULT 1.000000 CHECK (exchange_rate > 0),
    delivery_cost_total NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (delivery_cost_total >= 0),
    status              VARCHAR(24)   NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted', 'cancelled')),
    notes               TEXT,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE purchase_receipts IS 'Документы закупок и приёмки товара на склад';

CREATE INDEX idx_purchase_receipts_date ON purchase_receipts (receipt_date);


CREATE TABLE inventory_lots (
    id                       BIGSERIAL PRIMARY KEY,
    purchase_receipt_id      BIGINT        REFERENCES purchase_receipts(id),
    product_id               BIGINT        NOT NULL REFERENCES products(id),
    source_type              VARCHAR(24)   NOT NULL DEFAULT 'purchase' CHECK (source_type IN ('purchase', 'opening_balance', 'inventory_surplus')),
    received_at              TIMESTAMPTZ   NOT NULL, -- Ключ сортировки FIFO: ORDER BY received_at ASC, id ASC
    initial_qty              INTEGER       NOT NULL CHECK (initial_qty > 0),
    remaining_qty            INTEGER       NOT NULL CHECK (remaining_qty >= 0 AND remaining_qty <= initial_qty),
    purchase_unit_price      NUMERIC(14,4) NOT NULL CHECK (purchase_unit_price >= 0), -- В базовой валюте учёта (RUB)
    landed_overhead_per_unit NUMERIC(14,4) NOT NULL DEFAULT 0.0000 CHECK (landed_overhead_per_unit >= 0),
    unit_cost                NUMERIC(14,4) GENERATED ALWAYS AS (purchase_unit_price + landed_overhead_per_unit) STORED,
    created_at               TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE inventory_lots IS 'Партии товара с зафиксированной себестоимостью единицы для списания по FIFO';

-- Быстрый поиск открытых партий по товару в строгом порядке FIFO
CREATE INDEX idx_inventory_lots_fifo_open
    ON inventory_lots (product_id, received_at ASC, id ASC)
    WHERE remaining_qty > 0;

CREATE INDEX idx_inventory_lots_product_all
    ON inventory_lots (product_id, received_at ASC, id ASC);


-- =============================================================================
-- 3. ПРОДАЖИ, ВОЗВРАТЫ И РЕГИСТР СЕБЕСТОИМОСТИ FIFO
-- =============================================================================

CREATE TABLE sales (
    id                      BIGSERIAL PRIMARY KEY,
    marketplace_account_id  BIGINT        NOT NULL REFERENCES marketplace_accounts(id),
    mapping_id              BIGINT        REFERENCES marketplace_product_mappings(id),
    product_id              BIGINT        REFERENCES products(id), -- NULL допустим до завершения маппинга
    external_order_id       VARCHAR(128)  NOT NULL, -- Ozon: posting_number; WB: srid / gNumber
    external_line_id        VARCHAR(128)  NOT NULL DEFAULT '', -- Идентификатор позиции внутри отправления
    order_date              TIMESTAMPTZ   NOT NULL,
    sale_date               TIMESTAMPTZ, -- Дата фактической реализации/выкупа (точка списания FIFO)
    quantity                INTEGER       NOT NULL CHECK (quantity > 0),
    gross_amount            NUMERIC(14,2) NOT NULL DEFAULT 0.00, -- Розничная сумма до скидок
    discount_amount         NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    net_revenue             NUMERIC(14,2) NOT NULL DEFAULT 0.00, -- Выручка продавца до удержаний МП
    currency                CHAR(3)       NOT NULL DEFAULT 'RUB',
    status                  VARCHAR(24)   NOT NULL CHECK (status IN ('ordered', 'delivered', 'cancelled', 'returned', 'partially_returned')),
    source_updated_at       TIMESTAMPTZ,
    payload_hash            CHAR(64)      NOT NULL, -- SHA-256 нормализованного полезного содержимого
    revision                INTEGER       NOT NULL DEFAULT 1,
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    UNIQUE (marketplace_account_id, external_order_id, external_line_id)
);

COMMENT ON TABLE sales IS 'Нормализованные позиции заказов и продаж маркетплейсов';

CREATE INDEX idx_sales_fifo_timeline
    ON sales (product_id, sale_date ASC, id ASC)
    WHERE status IN ('delivered', 'returned', 'partially_returned') AND sale_date IS NOT NULL;

CREATE INDEX idx_sales_account_date ON sales (marketplace_account_id, sale_date);
CREATE INDEX idx_sales_unmapped ON sales (marketplace_account_id) WHERE product_id IS NULL;


CREATE TABLE returns (
    id                      BIGSERIAL PRIMARY KEY,
    marketplace_account_id  BIGINT        NOT NULL REFERENCES marketplace_accounts(id),
    sale_id                 BIGINT        REFERENCES sales(id),
    product_id              BIGINT        REFERENCES products(id),
    external_return_id      VARCHAR(128)  NOT NULL,
    return_date             TIMESTAMPTZ   NOT NULL,
    quantity                INTEGER       NOT NULL CHECK (quantity > 0),
    refund_amount           NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    disposition             VARCHAR(24)   NOT NULL DEFAULT 'pending' CHECK (disposition IN ('pending', 'resellable', 'defective', 'lost')),
    reason                  VARCHAR(255),
    payload_hash            CHAR(64)      NOT NULL,
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    UNIQUE (marketplace_account_id, external_return_id)
);

COMMENT ON TABLE returns IS 'Возвраты покупателей с признаком пригодности к повторной продаже';

CREATE INDEX idx_returns_sale ON returns (sale_id) WHERE sale_id IS NOT NULL;
CREATE INDEX idx_returns_product_date ON returns (product_id, return_date);


CREATE TABLE fifo_recalculation_runs (
    id                BIGSERIAL PRIMARY KEY,
    product_id        BIGINT      NOT NULL REFERENCES products(id),
    trigger_reason    VARCHAR(64) NOT NULL CHECK (trigger_reason IN (
                          'new_sale', 'purchase_changed', 'retroactive_mp_update', 'return_recorded', 'manual_recalc'
                      )),
    recalc_from_date  TIMESTAMPTZ NOT NULL,
    status            VARCHAR(24) NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
    started_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at       TIMESTAMPTZ
);

COMMENT ON TABLE fifo_recalculation_runs IS 'Журнал детерминированных пересчётов FIFO по товару';


CREATE TABLE fifo_allocations (
    id              BIGSERIAL PRIMARY KEY,
    recalc_run_id   BIGINT        NOT NULL REFERENCES fifo_recalculation_runs(id),
    product_id      BIGINT        NOT NULL REFERENCES products(id),
    lot_id          BIGINT        REFERENCES inventory_lots(id), -- NULL допускается только при нехватке остатка (shortage)
    sale_id         BIGINT        REFERENCES sales(id),
    return_id       BIGINT        REFERENCES returns(id),
    allocation_type VARCHAR(24)   NOT NULL CHECK (allocation_type IN (
                        'sale_outbound',      -- Списание партии на продажу (+)
                        'return_restock',     -- Возврат годного товара в исходную партию (-)
                        'inventory_writeoff', -- Прямое списание брака/утери со склада (+)
                        'shortage_fallback'   -- Расчётная себестоимость при продаже "в минус"
                    )),
    effective_at    TIMESTAMPTZ   NOT NULL,
    quantity        INTEGER       NOT NULL CHECK (quantity <> 0), -- >0 списание, <0 сторно при возврате на сток
    unit_cost       NUMERIC(14,4) NOT NULL CHECK (unit_cost >= 0),
    total_cost      NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * unit_cost, 2)) STORED,
    is_shortage     BOOLEAN       NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN       NOT NULL DEFAULT TRUE, -- Деактивируется при новом ретроспективном пересчёте
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CHECK (sale_id IS NOT NULL OR return_id IS NOT NULL OR allocation_type = 'inventory_writeoff'),
    CHECK ((is_shortage = FALSE AND lot_id IS NOT NULL) OR (is_shortage = TRUE))
);

COMMENT ON TABLE fifo_allocations IS 'Регистр списаний и сторнирований себестоимости по партиям FIFO';

CREATE INDEX idx_fifo_alloc_active_sale
    ON fifo_allocations (sale_id)
    WHERE is_active = TRUE AND sale_id IS NOT NULL;

CREATE INDEX idx_fifo_alloc_active_product_date
    ON fifo_allocations (product_id, effective_at)
    WHERE is_active = TRUE;

CREATE INDEX idx_fifo_alloc_lot
    ON fifo_allocations (lot_id)
    WHERE is_active = TRUE AND lot_id IS NOT NULL;


-- =============================================================================
-- 4. ФИНАНСОВЫЕ ОПЕРАЦИИ И РАСХОДЫ (P&L LEDGER)
-- =============================================================================

CREATE TABLE expense_categories (
    id                BIGSERIAL PRIMARY KEY,
    code              VARCHAR(64)  NOT NULL UNIQUE,
    name              VARCHAR(128) NOT NULL,
    pnl_group         VARCHAR(32)  NOT NULL CHECK (pnl_group IN (
                          'revenue', 'cogs', 'marketplace_variable', 'marketplace_indirect', 'opex', 'other'
                      )),
    allocation_method VARCHAR(32)  NOT NULL DEFAULT 'direct' CHECK (allocation_method IN (
                          'direct', 'by_revenue', 'by_units', 'unallocated'
                      ))
);

COMMENT ON TABLE expense_categories IS 'Классификатор статей доходов и расходов для управленческого P&L';

-- Базовый набор статей для старта
INSERT INTO expense_categories (code, name, pnl_group, allocation_method) VALUES
    ('mp_commission',        'Комиссия маркетплейса',          'marketplace_variable', 'direct'),
    ('mp_logistics_forward', 'Логистика доставки клиенту',     'marketplace_variable', 'direct'),
    ('mp_logistics_reverse', 'Обратная логистика / возврат',   'marketplace_variable', 'direct'),
    ('mp_acquiring',         'Эквайринг',                      'marketplace_variable', 'direct'),
    ('mp_storage',           'Платное хранение на складе МП',  'marketplace_indirect', 'by_units'),
    ('mp_ads',               'Внутренняя реклама МП',          'marketplace_indirect', 'direct'),
    ('mp_penalty',           'Штрафы и удержания МП',          'marketplace_indirect', 'direct'),
    ('mp_compensation',      'Компенсации от маркетплейса',    'other',                'direct'),
    ('opex_fulfillment',     'Фулфилмент / упаковка',          'opex',                 'by_units'),
    ('opex_payroll',         'ФОТ команды',                    'opex',                 'unallocated'),
    ('opex_rent',            'Аренда офиса и склада',          'opex',                 'unallocated'),
    ('opex_other',           'Прочие операционные расходы',    'opex',                 'unallocated');


CREATE TABLE financial_transactions (
    id                          BIGSERIAL PRIMARY KEY,
    source_type                 VARCHAR(32)   NOT NULL CHECK (source_type IN (
                                    'marketplace_api', 'manual_opex', 'bank_import', 'system_adjustment'
                                )),
    marketplace_account_id      BIGINT        REFERENCES marketplace_accounts(id),
    external_transaction_id     VARCHAR(128), -- Уникальный ID операции + тип начисления в API МП
    category_id                 BIGINT        NOT NULL REFERENCES expense_categories(id),
    sale_id                     BIGINT        REFERENCES sales(id),
    return_id                   BIGINT        REFERENCES returns(id),
    product_id                  BIGINT        REFERENCES products(id),
    event_date                  TIMESTAMPTZ   NOT NULL, -- Экономическая дата операции (accrual)
    report_date                 DATE,                   -- Дата финотчёта маркетплейса
    accounting_period           DATE          NOT NULL, -- Первое число месяца учёта (YYYY-MM-01)
    amount                      NUMERIC(14,2) NOT NULL, -- Знаковая сумма: '+' доход/компенсация, '-' расход/удержание
    currency                    CHAR(3)       NOT NULL DEFAULT 'RUB',
    is_adjustment               BOOLEAN       NOT NULL DEFAULT FALSE, -- Ретроспективная корректировка/сторно
    supersedes_transaction_id   BIGINT        REFERENCES financial_transactions(id),
    status                      VARCHAR(24)   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'voided')),
    payload_hash                CHAR(64),
    description                 TEXT,
    created_at                  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CHECK (EXTRACT(DAY FROM accounting_period) = 1)
);

COMMENT ON TABLE financial_transactions IS 'Единый финансовый регистр: удержания/начисления МП и внутренние расходы OPEX';

CREATE UNIQUE INDEX uq_fin_tx_external_active
    ON financial_transactions (marketplace_account_id, external_transaction_id)
    WHERE external_transaction_id IS NOT NULL AND status = 'active' AND is_adjustment = FALSE;

CREATE INDEX idx_fin_tx_period_cat ON financial_transactions (accounting_period, category_id) WHERE status = 'active';
CREATE INDEX idx_fin_tx_sale ON financial_transactions (sale_id) WHERE sale_id IS NOT NULL AND status = 'active';
CREATE INDEX idx_fin_tx_product_period ON financial_transactions (product_id, accounting_period) WHERE product_id IS NOT NULL AND status = 'active';


-- =============================================================================
-- 5. СЛОЙ ИНТЕГРАЦИЙ, СЫРЫХ СОБЫТИЙ И TRANSACTIONAL OUTBOX
-- =============================================================================

CREATE TABLE sync_jobs (
    id                      BIGSERIAL PRIMARY KEY,
    marketplace_account_id  BIGINT       NOT NULL REFERENCES marketplace_accounts(id),
    entity_type             VARCHAR(32)  NOT NULL CHECK (entity_type IN (
                                'products', 'orders', 'sales', 'returns', 'finance_transactions', 'ads'
                            )),
    sync_mode               VARCHAR(24)  NOT NULL CHECK (sync_mode IN ('incremental', 'lookback_sweep', 'full_backfill')),
    window_from             TIMESTAMPTZ  NOT NULL,
    window_to               TIMESTAMPTZ  NOT NULL,
    cursor_state            JSONB,
    status                  VARCHAR(24)  NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'partial')),
    records_fetched         INTEGER      NOT NULL DEFAULT 0,
    records_changed         INTEGER      NOT NULL DEFAULT 0,
    error_message           TEXT,
    started_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    finished_at             TIMESTAMPTZ
);

CREATE INDEX idx_sync_jobs_account_entity ON sync_jobs (marketplace_account_id, entity_type, started_at DESC);


CREATE TABLE raw_marketplace_events (
    id                      BIGSERIAL PRIMARY KEY,
    sync_job_id             BIGINT       NOT NULL REFERENCES sync_jobs(id),
    marketplace_account_id  BIGINT       NOT NULL REFERENCES marketplace_accounts(id),
    entity_type             VARCHAR(32)  NOT NULL,
    external_id             VARCHAR(128) NOT NULL,
    payload                 JSONB        NOT NULL,
    payload_hash            CHAR(64)     NOT NULL,
    ingested_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    processed_at            TIMESTAMPTZ,
    processing_status       VARCHAR(24)  NOT NULL DEFAULT 'pending' CHECK (processing_status IN (
                                'pending', 'processed', 'failed', 'skipped_unchanged'
                            ))
);

COMMENT ON TABLE raw_marketplace_events IS 'Append-only буфер сырых ответов API маркетплейсов для аудита и повторного парсинга';

CREATE INDEX idx_raw_events_lookup
    ON raw_marketplace_events (marketplace_account_id, entity_type, external_id, ingested_at DESC);

CREATE INDEX idx_raw_events_pending
    ON raw_marketplace_events (ingested_at ASC)
    WHERE processing_status = 'pending';


CREATE TABLE outbox_events (
    id              BIGSERIAL PRIMARY KEY,
    event_type      VARCHAR(64) NOT NULL, -- Напр.: sale.upserted, purchase.posted, fifo.recalculated, sku.unmapped
    aggregate_type  VARCHAR(64) NOT NULL,
    aggregate_id    BIGINT      NOT NULL,
    payload         JSONB       NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at    TIMESTAMPTZ
);

COMMENT ON TABLE outbox_events IS 'Transactional Outbox для слабосвязанного взаимодействия с будущими модулями';

CREATE INDEX idx_outbox_unpublished ON outbox_events (created_at ASC) WHERE published_at IS NULL;


-- =============================================================================
-- 6. ПРИМЕР АНАЛИТИЧЕСКОЙ ВИТРИНЫ (UNIT-ЭКОНОМИКА / P&L ПО SKU И КАНАЛУ)
-- =============================================================================

CREATE OR REPLACE VIEW v_sku_marketplace_pnl AS
WITH sales_agg AS (
    SELECT
        date_trunc('month', s.sale_date)::DATE AS accounting_period,
        s.marketplace_account_id,
        s.product_id,
        SUM(s.quantity)                        AS units_sold,
        SUM(s.net_revenue)                     AS revenue
    FROM sales s
    WHERE s.status IN ('delivered', 'returned', 'partially_returned')
      AND s.sale_date IS NOT NULL
      AND s.product_id IS NOT NULL
    GROUP BY 1, 2, 3
),
returns_agg AS (
    SELECT
        date_trunc('month', r.return_date)::DATE AS accounting_period,
        r.marketplace_account_id,
        r.product_id,
        SUM(r.quantity)                          AS units_returned,
        SUM(r.refund_amount)                     AS refunds
    FROM returns r
    WHERE r.product_id IS NOT NULL
    GROUP BY 1, 2, 3
),
cogs_agg AS (
    SELECT
        date_trunc('month', fa.effective_at)::DATE AS accounting_period,
        COALESCE(s.marketplace_account_id, r.marketplace_account_id) AS marketplace_account_id,
        fa.product_id,
        SUM(fa.total_cost)                         AS cogs_fifo
    FROM fifo_allocations fa
    LEFT JOIN sales   s ON s.id = fa.sale_id
    LEFT JOIN returns r ON r.id = fa.return_id
    WHERE fa.is_active = TRUE
    GROUP BY 1, 2, 3
),
fees_agg AS (
    SELECT
        ft.accounting_period,
        ft.marketplace_account_id,
        ft.product_id,
        SUM(ft.amount) FILTER (WHERE ec.pnl_group = 'marketplace_variable') AS mp_variable_fees,
        SUM(ft.amount) FILTER (WHERE ec.pnl_group = 'marketplace_indirect') AS mp_indirect_fees,
        SUM(ft.amount) FILTER (WHERE ec.pnl_group = 'other')                AS mp_other_adjustments
    FROM financial_transactions ft
    JOIN expense_categories ec ON ec.id = ft.category_id
    WHERE ft.status = 'active'
      AND ft.product_id IS NOT NULL
    GROUP BY 1, 2, 3
),
keys AS (
    SELECT accounting_period, marketplace_account_id, product_id FROM sales_agg
    UNION
    SELECT accounting_period, marketplace_account_id, product_id FROM returns_agg
    UNION
    SELECT accounting_period, marketplace_account_id, product_id FROM cogs_agg
    UNION
    SELECT accounting_period, marketplace_account_id, product_id FROM fees_agg
)
SELECT
    k.accounting_period,
    ma.marketplace_code,
    ma.account_name,
    p.internal_sku,
    p.name                                                              AS product_name,
    COALESCE(sa.units_sold, 0)                                          AS units_sold,
    COALESCE(ra.units_returned, 0)                                      AS units_returned,
    COALESCE(sa.revenue, 0) - COALESCE(ra.refunds, 0)                   AS net_sales_revenue,
    COALESCE(ca.cogs_fifo, 0)                                           AS cogs_fifo,
    COALESCE(fa.mp_variable_fees, 0)                                    AS mp_variable_fees,
    COALESCE(fa.mp_indirect_fees, 0)                                    AS mp_indirect_fees,
    COALESCE(fa.mp_other_adjustments, 0)                                AS mp_other_adjustments,
    -- Вклад в маржинальную прибыль (до общехозяйственных OPEX):
    -- fees имеют отрицательный знак для расходов и положительный для компенсаций
    (
        (COALESCE(sa.revenue, 0) - COALESCE(ra.refunds, 0))
        - COALESCE(ca.cogs_fifo, 0)
        + COALESCE(fa.mp_variable_fees, 0)
        + COALESCE(fa.mp_indirect_fees, 0)
        + COALESCE(fa.mp_other_adjustments, 0)
    )                                                                   AS contribution_margin
FROM keys k
JOIN products p              ON p.id = k.product_id
JOIN marketplace_accounts ma ON ma.id = k.marketplace_account_id
LEFT JOIN sales_agg   sa     ON (sa.accounting_period, sa.marketplace_account_id, sa.product_id) = (k.accounting_period, k.marketplace_account_id, k.product_id)
LEFT JOIN returns_agg ra     ON (ra.accounting_period, ra.marketplace_account_id, ra.product_id) = (k.accounting_period, k.marketplace_account_id, k.product_id)
LEFT JOIN cogs_agg    ca     ON (ca.accounting_period, ca.marketplace_account_id, ca.product_id) = (k.accounting_period, k.marketplace_account_id, k.product_id)
LEFT JOIN fees_agg    fa     ON (fa.accounting_period, fa.marketplace_account_id, fa.product_id) = (k.accounting_period, k.marketplace_account_id, k.product_id);

COMMIT;
