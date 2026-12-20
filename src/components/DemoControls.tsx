import { RotateCcw, SlidersHorizontal, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import {
  ORDER_STATUS_META,
  ORDER_STATUS_SEQUENCE,
  PAYMENT_STATUS_META,
  PAYMENT_STATUS_SEQUENCE,
} from '../data/statuses';
import type { OrderProcessingStatus, PaymentStatus } from '../types/order';

interface DemoControlsProps {
  orderStatus: OrderProcessingStatus;
  paymentStatus: PaymentStatus;
  onOrderStatusChange: (status: OrderProcessingStatus) => void;
  onPaymentStatusChange: (status: PaymentStatus) => void;
  onReset: () => void;
  isModified: boolean;
}

export function DemoControls({
  orderStatus,
  paymentStatus,
  onOrderStatusChange,
  onPaymentStatusChange,
  onReset,
  isModified,
}: DemoControlsProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <section
      aria-label="Демо-переключатель состояний прототипа"
      className="rounded-2xl border border-dashed border-slate-300 bg-white/90 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
          <span>Демо-режим: переключение состояний</span>
          <span className="hidden sm:inline font-normal text-slate-500">
            (обработка и оплата независимы)
          </span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {isModified && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            Сбросить к исходному (9/10)
          </button>
        )}
      </div>

      {expanded && (
        <div className="border-t border-slate-200/80 px-4 py-3 grid gap-3 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Этап обработки заявки
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ORDER_STATUS_SEQUENCE.map((statusId) => {
                const meta = ORDER_STATUS_META[statusId];
                const active = orderStatus === statusId;
                return (
                  <button
                    key={statusId}
                    type="button"
                    onClick={() => onOrderStatusChange(statusId)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {meta.step}. {meta.shortLabel}
                    {meta.buyerActionRequired && (
                      <span
                        className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${
                          active ? 'bg-amber-400' : 'bg-amber-500'
                        }`}
                        title="Требуется действие покупателя"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-0 lg:border-l lg:border-slate-200 lg:pl-4">
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Статус оплаты (отдельно)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_STATUS_SEQUENCE.map((payId) => {
                const meta = PAYMENT_STATUS_META[payId];
                const active = paymentStatus === payId;
                return (
                  <button
                    key={payId}
                    type="button"
                    onClick={() => onPaymentStatusChange(payId)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
