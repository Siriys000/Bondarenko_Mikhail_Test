import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  HelpCircle,
  Loader2,
  Package,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DemoControls } from './components/DemoControls';
import { OrderItemsSection } from './components/OrderItemsSection';
import { OrderSummaryCard } from './components/OrderSummaryCard';
import { OrderTimeline } from './components/OrderTimeline';
import { PayerDetailsCard } from './components/PayerDetailsCard';
import { ToneBadge } from './components/ToneBadge';
import {
  ORDER_STATUS_META,
  ORDER_STATUS_SEQUENCE,
  PAYMENT_STATUS_META,
} from './data/statuses';
import type { OrderData, OrderProcessingStatus, PaymentStatus } from './types/order';
import { computeOrderMetrics, resolvePublicAssetUrl } from './utils/orderMath';

const DEFAULT_ORDER_STATUS: OrderProcessingStatus = 'in_review';
const DEFAULT_PAYMENT_STATUS: PaymentStatus = 'unpaid';

export default function App() {
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [orderStatus, setOrderStatus] = useState<OrderProcessingStatus>(DEFAULT_ORDER_STATUS);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(DEFAULT_PAYMENT_STATUS);
  const [showStatusGuide, setShowStatusGuide] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const loadOrder = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await fetch(resolvePublicAssetUrl('data/order.json'));
      if (!response.ok) {
        throw new Error(`Ошибка загрузки данных (${response.status})`);
      }
      const data: OrderData = await response.json();
      setOrder(data);
      setPaymentStatus(data.paymentStatus ?? DEFAULT_PAYMENT_STATUS);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить заявку.');
    }
  }, []);

  useEffect(() => {
    void loadOrder();
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [loadOrder]);

  const metrics = useMemo(() => (order ? computeOrderMetrics(order.items) : null), [order]);

  const statusMeta = ORDER_STATUS_META[orderStatus];
  const paymentMeta = PAYMENT_STATUS_META[paymentStatus];
  const isModified =
    orderStatus !== DEFAULT_ORDER_STATUS || paymentStatus !== DEFAULT_PAYMENT_STATUS;

  const handleOrderStatusChange = useCallback((next: OrderProcessingStatus) => {
    setOrderStatus(next);
    setPaymentStatus(ORDER_STATUS_META[next].defaultPaymentStatus);
  }, []);

  const handleReset = useCallback(() => {
    setOrderStatus(DEFAULT_ORDER_STATUS);
    setPaymentStatus(order?.paymentStatus ?? DEFAULT_PAYMENT_STATUS);
    showToast('Возвращено исходное состояние заявки (9/10)');
  }, [order?.paymentStatus, showToast]);

  const handleCopyOrderNumber = useCallback(async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.number);
      setCopiedNumber(true);
      showToast(`Номер заявки ${order.number} скопирован`);
      window.setTimeout(() => setCopiedNumber(false), 1800);
    } catch {
      showToast('Не удалось скопировать номер');
    }
  }, [order, showToast]);

  const handleApproveSelection = useCallback(() => {
    setOrderStatus('ready_for_payment');
    setPaymentStatus('unpaid');
    showToast('Подбор подтверждён. Счёт готов к оплате.');
  }, [showToast]);

  const handleInvoiceDownload = useCallback(() => {
    if (!order) return;
    showToast(`Скачивание учебного счёта ${order.invoice.filename}`);
  }, [order, showToast]);

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <h1 className="text-lg font-semibold text-slate-900">Не удалось открыть заявку</h1>
          <p className="text-sm text-slate-500">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadOrder()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <RefreshCw className="h-4 w-4" />
            Повторить попытку
          </button>
        </div>
      </div>
    );
  }

  if (!order || !metrics) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Загружаем данные заявки…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top application bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Package className="h-4 w-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-semibold text-slate-900 truncate">Кабинет покупателя</p>
              <p className="text-[11px] text-slate-500 truncate">Заявки и счета · прототип</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowStatusGuide((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">О статусах</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        {/* Demo mode controls */}
        <DemoControls
          orderStatus={orderStatus}
          paymentStatus={paymentStatus}
          onOrderStatusChange={handleOrderStatusChange}
          onPaymentStatusChange={setPaymentStatus}
          onReset={handleReset}
          isModified={isModified}
        />

        {/* Optional Status Lifecycle Guide */}
        {showStatusGuide && (
          <section
            aria-label="Схема статусов заявки"
            className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Как устроены статусы обработки и оплаты
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Статус обработки отражает работу менеджера и поставщиков, а статус оплаты
                  учитывается отдельно — заявка может быть частично подобрана при неоплаченном счёте
                  или готовиться к отгрузке только после оплаты.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusGuide(false)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 shrink-0"
              >
                Скрыть
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ORDER_STATUS_SEQUENCE.map((id) => {
                const item = ORDER_STATUS_META[id];
                return (
                  <div
                    key={id}
                    className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.step}. {item.label}
                      </span>
                      {item.buyerActionRequired && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          Действие
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600">{item.summary}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Order Header & Status Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-6">
          {/* Top metadata row */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 tabular-nums">
                  Заявка № {order.number}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleCopyOrderNumber()}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                  title="Скопировать номер заявки"
                  aria-label="Скопировать номер заявки"
                >
                  {copiedNumber ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="text-xs sm:text-sm text-slate-500">
                Покупатель: <span className="font-medium text-slate-700">{order.payer.name}</span> ·{' '}
                {metrics.matchedCount} из {metrics.totalCount} позиций подобрано
              </p>
            </div>

            {/* Distinct Processing & Payment Status Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-col items-start sm:items-end gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Обработка
                </span>
                <ToneBadge tone={statusMeta.badgeTone} dot>
                  {statusMeta.label}
                </ToneBadge>
              </div>

              <div className="hidden sm:block h-8 w-px bg-slate-200 mx-1" aria-hidden="true" />

              <div className="flex flex-col items-start sm:items-end gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Оплата
                </span>
                <ToneBadge tone={paymentMeta.tone} dot>
                  {paymentMeta.label}
                </ToneBadge>
              </div>
            </div>
          </div>

          {/* Buyer-friendly current status explanation */}
          <div
            className={`rounded-xl p-4 ring-1 ${
              statusMeta.buyerActionRequired
                ? 'bg-amber-50/75 ring-amber-200/90'
                : 'bg-slate-50/90 ring-slate-200/80'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  {statusMeta.buyerActionRequired ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  ) : statusMeta.id === 'completed' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <FileCheck2 className="h-4 w-4 text-blue-600 shrink-0" />
                  )}
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                    {statusMeta.title}
                  </h2>
                  {statusMeta.buyerActionRequired ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Требуется действие покупателя
                    </span>
                  ) : (
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                      Действие не требуется
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-700">
                  {statusMeta.summary}
                </p>
                <p className="flex items-start gap-1.5 pt-0.5 text-xs text-slate-500">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>
                    <strong className="font-medium text-slate-600">Что дальше:</strong>{' '}
                    {statusMeta.nextStepHint}
                  </span>
                </p>
              </div>

              {statusMeta.id === 'awaiting_approval' && (
                <button
                  type="button"
                  onClick={handleApproveSelection}
                  className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Подтвердить подбор
                </button>
              )}
            </div>
          </div>

          {/* Interactive Timeline */}
          <div className="pt-1">
            <OrderTimeline
              currentStatus={orderStatus}
              onSelectStatus={handleOrderStatusChange}
            />
          </div>
        </section>

        {/* Main 2-column content grid */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
          {/* Left: Product Positions */}
          <OrderItemsSection
            items={order.items}
            matchedCount={metrics.matchedCount}
            pendingCount={metrics.pendingCount}
          />

          {/* Right: Summary & Payer Details (sticky on desktop) */}
          <div className="space-y-5 lg:sticky lg:top-20">
            <OrderSummaryCard
              metrics={metrics}
              invoice={order.invoice}
              statusMeta={statusMeta}
              paymentMeta={paymentMeta}
              onPrimaryAction={handleApproveSelection}
              onInvoiceDownload={handleInvoiceDownload}
            />
            <PayerDetailsCard payer={order.payer} onCopy={showToast} />
          </div>
        </div>
      </main>

      {/* Footer disclaimer */}
      <footer className="mt-10 border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Демонстрационный прототип кабинета покупателя. Все реквизиты, товары и счёт{' '}
            <span className="font-mono text-slate-600">{order.invoice.number}</span> учебные и не
            предназначены для оплаты.
          </p>
          <p className="shrink-0 text-slate-400">Данные загружены из order.json</p>
        </div>
      </footer>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg flex items-center gap-2 whitespace-nowrap"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
