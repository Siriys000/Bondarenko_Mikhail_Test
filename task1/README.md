# Задание №1. Архитектура и структура данных

Проектирование основы внутренней системы товарного учёта и управленческой финансовой аналитики для мультимаркетплейс-продаж (**Ozon**, **Wildberries**) с партионным расчётом себестоимости (**FIFO**) и устойчивостью к ретроспективным изменениям данных маркетплейсов.

> Полное SQL DDL описание базы данных (PostgreSQL 16+) находится в файле [`schema.sql`](./schema.sql).

---

## 1. Архитектура системы

Для прототипа с быстрым стартом и перспективой роста оптимальна архитектура **модульного монолита с разделением слоёв данных (Raw -> Core -> Marts)** и внутренней событийной шиной на базе **Transactional Outbox**.

```mermaid
flowchart TB
    subgraph EXT["Внешние источники"]
        OZ["Ozon Seller API"]
        WB["Wildberries API (Stats / Finance / Content)"]
        MAN["Ввод закупок, OPEX, CSV/Excel"]
    end

    subgraph ING["Слой интеграций (Adapters & Workers)"]
        SCH["Планировщик задач (Incremental + Lookback Window)"]
        OZA["Ozon Connector Adapter"]
        WBA["WB Connector Adapter"]
        RL["Rate Limiter & Retry Policy"]
        NORM["Normalizer & SKU Mapper"]
    end

    subgraph CORE["Ядро системы (Modular Monolith / Domain Services)"]
        CAT["Catalog & Mapping Service"]
        PUR["Purchases & Lots Service"]
        FIFO["Deterministic FIFO Engine"]
        FIN["Financial Ledger & P&L Service"]
        OUT["Outbox Dispatcher / Event Bus"]
    end

    subgraph DB["PostgreSQL 16+"]
        RAW[("Raw Layer: raw_marketplace_events, sync_jobs")]
        OLTP[("Core Layer: products, lots, sales, returns, fifo_allocations, financial_transactions")]
        MART[("Analytics Layer: Views / Materialized P&L Marts")]
    end

    subgraph UI["Потребители и будущие модули"]
        API["REST API (FastAPI)"]
        DASH["Web UI / BI Дашборды"]
        EXTMOD["Подключаемые модули (Реклама, Закупки/OOS, 1С, Ценообразование)"]
    end

    OZ <--> OZA
    WB <--> WBA
    SCH --> OZA
    SCH --> WBA
    OZA --- RL
    WBA --- RL
    OZA --> RAW
    WBA --> RAW

    RAW --> NORM
    NORM --> CAT
    NORM --> OLTP
    MAN --> API
    API --> CAT
    API --> PUR
    API --> FIN

    PUR --> OLTP
    OLTP --> OUT
    OUT --> FIFO
    FIFO --> OLTP
    OLTP --> MART
    MART --> API
    API --> DASH
    OUT -.-> EXTMOD
```

### Ключевые архитектурные принципы

1. **Трёхслойная модель данных**:
   - **Raw / Landing (`raw_marketplace_events`)** — неизменяемое (`append-only`) хранение сырых JSON-ответов Ozon и WB с SHA-256 хешем полезной нагрузки. Позволяет безопасно перезапускать парсинг при смене логики без повторных обращений к API.
   - **Core Domain (нормализованный OLTP)** — канонические сущности, не зависящие от терминологии конкретного маркетплейса.
   - **Analytics Marts (`v_sku_marketplace_pnl`, материализованные витрины)** — расчёт выручки, себестоимости, удержаний МП, маржинальности, ROI и P&L без тяжёлых пересчётов «на лету» на фронтенде.
2. **Разделение фактов и расчётного слоя FIFO**: первичные документы (`purchase_receipts`, `sales`, `returns`) отделены от расчётных списаний (`fifo_allocations`). При любой ретроспективной правке движок FIFO детерминированно пересчитывает цепочку списаний для затронутого товара.
3. **Изоляция неразмеченных данных (карантин SKU)**: продажа или финоперация по новому внешнему артикулу, ещё не сопоставленному с внутренним `product_id`, **не отбрасывается**, а сохраняется с `product_id = NULL` и флагом `unmapped` + событием для менеджера. После маппинга расчёт FIFO и витрины автоматически достраиваются.

---

## 2. Основные сущности и структура базы данных

### Группы сущностей

| Домен | Таблицы | Назначение |
|---|---|---|
| **Каталог и маппинг** | `products`, `marketplace_accounts`, `marketplace_product_mappings` | Единый внутренний SKU, несколько кабинетов/юрлиц, связь с разными ID на Ozon (`product_id`, `sku`, `offer_id`) и WB (`nm_id`, `chrt_id`, `vendorCode`). |
| **Закупки и партии** | `suppliers`, `purchase_receipts`, `inventory_lots` | Неограниченное число закупок одного товара по разным ценам; каждая строка приёмки формирует FIFO-партию с ценой закупки и доп. расходами (доставка, таможня, упаковка). |
| **Продажи, возвраты, FIFO** | `sales`, `returns`, `fifo_recalculation_runs`, `fifo_allocations` | Реализации, возвраты с типом состояния товара (`resellable` / `defective` / `lost`) и версионируемый журнал списаний себестоимости из конкретных партий. |
| **Финансы и расходы** | `expense_categories`, `financial_transactions` | Единый финансовый регистр: комиссии, логистика, хранение, штрафы, реклама МП + внутренние расходы (OPEX) с битемпоральными датами (`event_date`, `report_date`, `accounting_period`). |
| **Интеграции и события** | `sync_jobs`, `raw_marketplace_events`, `outbox_events` | Курсоры и окна синхронизации, сырые JSON-ответы, Transactional Outbox для событийной связности модулей. |

### ER-диаграмма

```mermaid
erDiagram
    products ||--o{ marketplace_product_mappings : "mapped to"
    marketplace_accounts ||--o{ marketplace_product_mappings : "owns"

    suppliers ||--o{ purchase_receipts : "supplies"
    purchase_receipts ||--o{ inventory_lots : "creates"
    products ||--o{ inventory_lots : "stocked in"

    marketplace_accounts ||--o{ sales : "records"
    marketplace_product_mappings ||--o{ sales : "identifies"
    products ||--o{ sales : "sold as"

    sales ||--o{ returns : "reversed by"
    products ||--o{ returns : "returned"

    products ||--o{ fifo_recalculation_runs : "recalculated in"
    fifo_recalculation_runs ||--o{ fifo_allocations : "produces"
    inventory_lots ||--o{ fifo_allocations : "consumed from"
    sales ||--o{ fifo_allocations : "costed by"
    returns ||--o{ fifo_allocations : "restocked or written off"

    expense_categories ||--o{ financial_transactions : "classifies"
    marketplace_accounts ||--o{ financial_transactions : "billed in"
    sales ||--o{ financial_transactions : "direct order fees"
    returns ||--o{ financial_transactions : "return fees"
    products ||--o{ financial_transactions : "SKU fees (ads/storage)"

    marketplace_accounts ||--o{ sync_jobs : "synced via"
    sync_jobs ||--o{ raw_marketplace_events : "captures"

    products {
        bigint id PK
        varchar internal_sku UK
        varchar name
        varchar barcode
        numeric vat_rate
    }

    marketplace_accounts {
        bigint id PK
        varchar marketplace_code
        varchar account_name
        varchar legal_entity
    }

    marketplace_product_mappings {
        bigint id PK
        bigint marketplace_account_id FK
        bigint product_id FK
        varchar external_product_id
        varchar external_sku
        varchar offer_id
        varchar mapping_status
    }

    purchase_receipts {
        bigint id PK
        bigint supplier_id FK
        varchar document_number
        timestamptz receipt_date
        numeric delivery_cost_total
    }

    inventory_lots {
        bigint id PK
        bigint purchase_receipt_id FK
        bigint product_id FK
        timestamptz received_at
        int initial_qty
        int remaining_qty
        numeric purchase_unit_price
        numeric landed_overhead_per_unit
        numeric unit_cost
    }

    sales {
        bigint id PK
        bigint marketplace_account_id FK
        bigint product_id FK
        varchar external_order_id
        timestamptz sale_date
        int quantity
        numeric net_revenue
        varchar status
        char payload_hash
        int revision
    }

    returns {
        bigint id PK
        bigint sale_id FK
        bigint product_id FK
        varchar external_return_id
        timestamptz return_date
        int quantity
        numeric refund_amount
        varchar disposition
    }

    fifo_allocations {
        bigint id PK
        bigint recalc_run_id FK
        bigint product_id FK
        bigint lot_id FK
        bigint sale_id FK
        bigint return_id FK
        varchar allocation_type
        int quantity
        numeric unit_cost
        numeric total_cost
        boolean is_active
    }

    financial_transactions {
        bigint id PK
        varchar source_type
        bigint marketplace_account_id FK
        bigint category_id FK
        bigint sale_id FK
        bigint product_id FK
        timestamptz event_date
        date report_date
        date accounting_period
        numeric amount
        boolean is_adjustment
        varchar status
    }
```

> Детальные типы колонок, `CHECK`-ограничения, частичные индексы для быстрого поиска открытых FIFO-партий и SQL-витрина `v_sku_marketplace_pnl` приведены в [`schema.sql`](./schema.sql).

---

## 3. Связь поступлений, товаров, продаж, FIFO и финансовых операций

### Сквозная цепочка движения товара и денег

```mermaid
flowchart LR
    P1["Закупка #1: 10 шт. x 500 ₽ (01.12)"] --> L1["inventory_lots #101 (unit_cost = 500 ₽)"]
    P2["Закупка #2: 10 шт. x 600 ₽ (10.12)"] --> L2["inventory_lots #102 (unit_cost = 600 ₽)"]

    L1 -->|"FIFO: 10 шт. x 500 ₽"| FA["fifo_allocations (COGS = 6 200 ₽)"]
    L2 -->|"FIFO: 2 шт. x 600 ₽"| FA

    S["Продажа на WB/Ozon: 12 шт. x 1 500 ₽ (выручка 18 000 ₽)"] --> FA
    S --> FT["financial_transactions (Комиссия -2 700 ₽, Логистика -1 200 ₽, Хранение -300 ₽)"]
    OPEX["Внутренние расходы OPEX (Фулфилмент, ФОТ, Аренда)"] --> FT

    S --> PNL["Управленческий P&L / Unit-экономика"]
    FA --> PNL
    FT --> PNL
```

### Как работают ключевые сценарии

1. **Расчёт себестоимости FIFO**:
   - Все поступления по `product_id` упорядочиваются детерминированно: `ORDER BY received_at ASC, id ASC`.
   - При продаже (статус `delivered`) движок FIFO списывает нужное количество из самых старых партий с `remaining_qty > 0`, создавая записи `sale_outbound` в `fifo_allocations`.
   - В примере выше продажа 12 шт. раскладывается на 2 аллокации: `10 × 500 ₽` (партия #101) + `2 × 600 ₽` (партия #102) = **6 200 ₽**. При выручке 18 000 ₽ и удержаниях МП 4 200 ₽ маржинальный вклад (Contribution Margin) составит `18 000 − 6 200 − 4 200 = 7 600 ₽`.
2. **Обработка возвратов (`returns`)**:
   - Если `disposition = 'resellable'` (товар годен к продаже) — создаётся сторнирующая аллокация `return_restock` с `quantity < 0` в исходную списанную партию (сохраняя её дату и себестоимость), а остаток партии увеличивается.
   - Если `disposition IN ('defective', 'lost')` — сторнирующая аллокация **не создаётся** (товар не возвращается на доступный остаток, а ранее списанная при продаже себестоимость остаётся в расходах периода без двойного списания; при необходимости сумма переклассифицируется из COGS в статью потерь от брака). Для брака/утери непосредственно на складе (без продажи) используется отдельный тип `inventory_writeoff`.
3. **Продажа «в минус» (если поступление ещё не заведено)**:
   - Движок не блокирует загрузку продаж, а фиксирует аллокацию с флагом `is_shortage = TRUE` и расчётной себестоимостью (например, по последней известной партии или 0 с предупреждением в UI). Как только менеджер проведёт документ закупки, событие `purchase.posted` автоматически перезапустит FIFO и заменит временную аллокацию точной.
4. **Связь финансовых операций с аналитикой (3 уровня привязки)**:
   - **Уровень заказа (`sale_id` / `return_id`)**: комиссия, эквайринг, прямая и обратная логистика.
   - **Уровень товара (`product_id`)**: платное хранение, внутренняя реклама, штрафы по SKU.
   - **Уровень аккаунта / компании (`product_id IS NULL`)**: подписки, общие штрафы, аренда, ФОТ. В P&L компании они вычитаются ниже Contribution Margin (до EBITDA / чистой прибыли), а для расширенной unit-экономики могут аллоцироваться по правилу `expense_categories.allocation_method` (`by_revenue`, `by_units`).
5. **Обновление данных маркетплейсов задним числом**:
   - В таблицах используются **битемпоральные даты**: `event_date` (когда операция произошла экономически), `report_date` (в какой отчёт МП попала) и `accounting_period` (месяц управленческого учёта).
   - Для **открытого периода**: при изменении `payload_hash` запись в `sales`/`financial_transactions` обновляется (`revision + 1`), публикуется событие в `outbox_events`, и FIFO-движок пересчитывает `fifo_allocations` **только по затронутым `product_id`** начиная с даты изменения (предыдущие аллокации переводятся в `is_active = FALSE` с сохранением аудита в `fifo_recalculation_runs`).
   - Для **закрытого учётного периода**: исходные строки периода не перезаписываются «втихую» — формируется корректирующая запись (`is_adjustment = TRUE`, `supersedes_transaction_id`) либо отображается разница «как было на дату закрытия» vs «с учётом уточнений МП».

---

## 4. Организация интеграции с API Ozon и Wildberries

Интеграционный слой строится по паттерну **Ports & Adapters (единый интерфейс `MarketplaceConnector`)**, скрывающий различия API площадок от ядра системы.

```mermaid
sequenceDiagram
    participant Sched as Планировщик (Cron/Worker)
    participant Conn as Connector (Ozon / WB)
    participant MP as API Ozon / Wildberries
    participant Raw as raw_marketplace_events
    participant Norm as Normalizer & Mapper
    participant Core as Core DB + Outbox
    participant FIFO as FIFO Worker

    Sched->>Conn: Запуск sync_job (incremental или lookback_sweep)
    Conn->>MP: Запрос с Rate Limiter + Retry (backoff)
    MP-->>Conn: JSON-страница (postings / reportDetailByPeriod / finance ops)
    Conn->>Raw: Append raw JSON + вычисление payload_hash
    Raw->>Norm: Обработка только новых или изменившихся (hash diff)
    Norm->>Core: Идемпотентный UPSERT (sales, returns, financial_transactions) + Outbox event
    Core-->>FIFO: Событие sale.upserted / return.recorded
    FIFO->>Core: Транзакционный пересчёт FIFO по затронутому product_id
```

### Учёт специфики Ozon и Wildberries

| Аспект | Ozon Seller API | Wildberries API | Как унифицируется в системе |
|---|---|---|---|
| **Идентификация товара** | `product_id`, `sku` (FBO/FBS), `offer_id`, `barcode` | `nm_id`, `chrt_id`, `vendorCode`, `barcode` | Таблица `marketplace_product_mappings` (сопоставление сначала по связке `external_product_id + external_sku`, фолбэк по `barcode` / `offer_id`). |
| **Заказы и реализации** | `/v2/posting/fbo/list`, `/v3/posting/fbs/list` | Statistics API (`/api/v1/supplier/orders`, `sales`) | Нормализация в единую таблицу `sales` по ключу `(marketplace_account_id, external_order_id, external_line_id)`. |
| **Финансы и удержания** | `/v3/finance/transaction/list` (детализация услуг внутри операции) | `/api/v5/supplier/reportDetailByPeriod` (курсор `rrdid`, строки с `srid`, `supplier_oper_name`) | Маппинг типов начислений каждой площадки в единый справочник `expense_categories` и запись в `financial_transactions`. |
| **Ретроспективные правки** | Смена статусов отправлений, доначисления/компенсации спустя дни | Финализация еженедельных отчётов, перерасчёты логистики и хранения задним числом | Двухконтурное расписание: **частый инкремент** (каждые 15–60 мин) + **скользящее окно сверки (`lookback_sweep`)** за последние 14–35 дней. |

### Инженерные гарантии надёжности интеграции

- **Идемпотентность**: все записи в Core имеют естественные уникальные ключи (`marketplace_account_id + external_id`). Повторный прогон за тот же период не создаёт дублей.
- **Сравнение по `payload_hash`**: если при повторной загрузке в окне сверки полезная нагрузка не изменилась, запись помечается `skipped_unchanged` и не вызывает лишний пересчёт FIFO.
- **Управление лимитами и сбоями**: per-account Token Bucket rate limiter (у WB жёсткие лимиты на статистические ручки — например, 1 запрос/мин для `reportDetailByPeriod`), экспоненциальный backoff на `429 / 5xx`, сохранение `cursor_state` в `sync_jobs` для продолжения с места обрыва.
- **Безопасность**: API-токены хранятся в секрет-хранилище (Vault / KMS / зашифрованные переменные окружения), в БД лежит только `credentials_ref`.

---

## 5. Подключение дополнительных модулей без переработки ядра

Ядро системы проектируется так, чтобы новые возможности добавлялись через **стабильные точки расширения (Extension Points)**, не требуя изменений в базовых таблицах учёта и FIFO:

1. **Новые маркетплейсы (Яндекс Маркет, Мегамаркет, Lamoda, собственный сайт)**:
   - Реализуется новый класс-адаптер интерфейса `MarketplaceConnector` (`fetch_products`, `fetch_sales`, `fetch_returns`, `fetch_finance_transactions`) и добавляется маппинг кодов операций в `expense_categories`.
   - Ядро (`products`, `inventory_lots`, `sales`, `fifo_allocations`, `financial_transactions`) и все отчёты работают **без изменений**.
2. **Подписчики на доменные события (`outbox_events`)**:
   - Любое значимое изменение в ядре порождает событие (`sale.upserted`, `purchase.posted`, `fifo.recalculated`, `sku.unmapped`, `lot.low_stock`).
   - Новые модули подписываются на эти события асинхронно (через PostgreSQL LISTEN/NOTIFY на старте или брокер Redis Streams / RabbitMQ / Kafka при росте нагрузки):
     - **Модуль прогнозирования закупок и контроля OOS**: слушает `sale.upserted` и `inventory_lots`, рассчитывает скорость продаж (velocity) и формирует заказы поставщикам.
     - **Модуль управления рекламой (DRR / ROAS)**: загружает рекламные кампании в свои таблицы, сопоставляет с `products` и пишет агрегированные расходы в `financial_transactions` (`category = mp_ads`).
     - **Модуль динамического ценообразования (репрайсер)**: читает актуальную FIFO-себестоимость из `inventory_lots` и маржинальность из витрины, отправляет новые цены в маркетплейс через отдельный write-порт.
     - **Модуль алертов (Telegram / Slack)**: реагирует на `sku.unmapped`, `shortage_fallback` (продажа в минус), падение маржи ниже порога или ошибки `sync_jobs`.
     - **Интеграция с 1С / МойСклад / банками**: двусторонний обмен документами закупок и банковскими выписками через стандартный сервис-слой (`PurchasesService`, `FinancialLedgerService`) без прямого доступа к БД ядра.
3. **Изоляция схем для новых модулей**:
   - Дополнительные модули хранят собственные таблицы в отдельных PostgreSQL-схемах (например, `ads.*`, `forecasting.*`, `pricing.*`), ссылаясь на ядро (`public.products`, `public.marketplace_accounts`) только через стабильные идентификаторы и публичные Read-витрины / сервисные контракты.

---

## 6. Обоснование ключевых технических решений

| Решение | Почему выбрано | Альтернатива и почему отклонена на старте |
|---|---|---|
| **PostgreSQL 16+ как единое хранилище (OLTP + JSONB + аналитические витрины)** | Строгие транзакции ACID (критично для FIFO и финансов), мощные индексы, `JSONB` для сырого слоя `raw_marketplace_events`, достаточная производительность для аналитики на миллионах строк без второго хранилища. | Связка PostgreSQL + ClickHouse на старте усложнит инфраструктуру и синхронизацию ретроспективных обновлений; ClickHouse легко подключить позже как read-реплику витрин через `outbox_events`. |
| **Детерминированный пересчёт `fifo_allocations` вместо одноразового декремента остатка** | Маркетплейсы обновляют данные задним числом, а закупки могут вноситься с задержкой. Наличие регистра аллокаций позволяет точечно и идемпотентно пересчитать себестоимость одного SKU без искажения истории. | Простое уменьшение `remaining_qty` при загрузке продажи ломается при отмене/возврате или вставке пропущенной закупки задним числом. |
| **Слой `raw_marketplace_events` + `payload_hash` + скользящее окно (`lookback_sweep`)** | Гарантирует обнаружение скрытых изменений отчётов Ozon/WB, защищает от потери данных при багах парсера и даёт полный аудит «что именно пришло из API». | Прямой парсинг API в рабочие таблицы не позволяет восстановить исходные данные и усложняет разбор расхождений с личным кабинетом МП. |
| **Карантин неразмеченных SKU (`product_id NULL`, `mapping_status = 'unmapped'`)** | В реальной работе новые карточки на МП часто появляются раньше, чем их сопоставляют в учётной системе. Карантин исключает потерю выручки и комиссий. | Жёсткий `NOT NULL` на `product_id` в `sales` приводил бы к падению синхронизации всего аккаунта из-за одного нового артикула. |
| **Модульный монолит (Python / FastAPI + воркеры) + Transactional Outbox** | Минимальный time-to-market для прототипа, единые транзакции, простая отладка и понятная траектория выделения тяжёлых модулей (интеграции, прогнозирование) в отдельные сервисы при росте нагрузки. | Микросервисная архитектура с первого дня создаёт лишние накладные расходы на распределённые транзакции, DevOps и поддержку контрактов. |
