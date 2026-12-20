import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Info,
  Truck,
} from 'lucide-react';
import type { InvoiceInfo, OrderStatusDefinition, PaymentStatusDefinition } from '../types/order';
import {
  formatRubFromKopecks,
  pluralizePositions,
  resolvePublicAssetUrl,
  type OrderSummaryMetrics,
} from '../utils/orderMath';
import { ToneBadge } from './ToneBadge';

interface OrderSummaryCardProps {
  metrics: OrderSummaryMetrics;
  invoice: InvoiceInfo;
  statusMeta: OrderStatusDefinition;
  paymentMeta: PaymentStatusDefinition;
  onPrimaryAction: () => void;
  onInvoiceDownload: () => void;
}

export function OrderSummaryCard({
  metrics,
  invoice,
  statusMeta,
  paymentMeta,
  onPrimaryAction,
  onInvoiceDownload,
}: OrderSummaryCardProps) {
  const invoiceHref = resolvePublicAssetUrl(invoice.url);
  const isApprovalStep = statusMeta.id === 'awaiting_approval';

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-5 space-y-5">
        {/* Preliminary total */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {metrics.pendingCount > 0 ? 'Предварительный итог' : 'Итого по заявке'}
            </span>
            <ToneBadge tone={paymentMeta.tone} dot>
              {paymentMeta.shortLabel}
            </ToneBadge>
          </div>

          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatRubFromKopecks(metrics.matchedTotalKopecks)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            По {metrics.matchedCount} оценённым {pluralizePositions(metrics.matchedCount)} из{' '}
            {metrics.totalCount}
          </p>
        </div>

        {/* Progress bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">Готовность подбора</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {metrics.matchedCount} / {metrics.totalCount} ({metrics.progressPercent}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${metrics.progressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>Подобрано: {metrics.totalUnitsMatched} шт.</span>
            {metrics.pendingCount > 0 && (
              <span className="text-amber-700 font-medium">
                Ожидает: {metrics.pendingCount} поз. ({metrics.totalUnitsPending} шт.)
              </span>
            )}
          </div>
        </div>

        {/* Why total may change */}
        {metrics.pendingCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50/80 p-3 ring-1 ring-amber-200/80">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="text-xs leading-relaxed text-amber-900">
              <p className="font-semibold">Сумма может измениться</p>
              <p className="mt-0.5 text-amber-800">
                Позиция №10 («Тройник DN160/110 45°», 4 шт.) ещё подбирается и не учтена в сумме.
                Итог обновится, когда менеджер добавит цену.
              </p>
            </div>
          </div>
        )}

        {/* Shipping ETA breakdown */}
        {metrics.etaGroups.length > 0 && (
          <div className="border-t border-slate-100 pt-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Truck className="h-3.5 w-3.5 text-slate-400" />
              <span>Ориентировочные сроки отгрузки</span>
            </div>
            <ul className="space-y-1.5">
              {metrics.etaGroups.map((group) => (
                <li
                  key={group.eta}
                  className="flex items-start justify-between gap-2 text-xs text-slate-600"
                >
                  <span className="leading-snug">{group.eta}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 tabular-nums">
                    {group.count} поз.
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Primary & Invoice CTA */}
        <div className="border-t border-slate-100 pt-4 space-y-2.5">
          {isApprovalStep ? (
            <>
              <button
                type="button"
                onClick={onPrimaryAction}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                {statusMeta.primaryCtaLabel}
              </button>
              <a
                href={invoiceHref}
                download={invoice.filename}
                onClick={onInvoiceDownload}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                {statusMeta.secondaryCtaLabel ?? 'Скачать счёт (PDF)'}
              </a>
            </>
          ) : (
            <a
              href={invoiceHref}
              download={invoice.filename}
              onClick={onInvoiceDownload}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <Download className="h-4 w-4" />
              {statusMeta.primaryCtaLabel}
            </a>
          )}

          {/* Invoice meta row */}
          <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="truncate text-xs font-semibold text-slate-800">
                  Счёт {invoice.number}
                </span>
              </div>
              <a
                href={invoiceHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-800 shrink-0"
              >
                Открыть
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">{statusMeta.invoiceHint}</p>
            {invoice.isTraining && (
              <p className="flex items-center gap-1 text-[11px] font-medium text-slate-600 pt-0.5">
                <Info className="h-3 w-3 shrink-0 text-slate-400" />
                <span>{invoice.note}</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
