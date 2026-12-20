import { Check, CircleDot } from 'lucide-react';
import { ORDER_STATUS_META, ORDER_STATUS_SEQUENCE } from '../data/statuses';
import type { OrderProcessingStatus } from '../types/order';

interface OrderTimelineProps {
  currentStatus: OrderProcessingStatus;
  onSelectStatus?: (status: OrderProcessingStatus) => void;
}

export function OrderTimeline({ currentStatus, onSelectStatus }: OrderTimelineProps) {
  const activeStep = ORDER_STATUS_META[currentStatus].step;

  return (
    <div aria-label="Этапы обработки заявки" className="w-full">
      {/* Desktop horizontal stepper */}
      <ol className="hidden md:grid grid-cols-6 gap-2">
        {ORDER_STATUS_SEQUENCE.map((statusId, index) => {
          const meta = ORDER_STATUS_META[statusId];
          const isCompleted = meta.step < activeStep;
          const isCurrent = meta.step === activeStep;
          const isActionCurrent = isCurrent && meta.buyerActionRequired;

          return (
            <li key={statusId} className="relative flex flex-col">
              {/* Connector line */}
              {index < ORDER_STATUS_SEQUENCE.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`absolute top-3.5 left-1/2 w-full h-0.5 ${
                    isCompleted ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                />
              )}

              <button
                type="button"
                onClick={() => onSelectStatus?.(statusId)}
                className="group relative z-10 flex flex-col items-center text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg py-0.5"
                title={`${meta.step}. ${meta.label}`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                    isCompleted
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : isActionCurrent
                        ? 'border-amber-500 bg-amber-50 text-amber-700 ring-4 ring-amber-100'
                        : isCurrent
                          ? 'border-blue-600 bg-blue-50 text-blue-700 ring-4 ring-blue-100'
                          : 'border-slate-300 bg-white text-slate-400 group-hover:border-slate-400 group-hover:text-slate-600'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  ) : isCurrent ? (
                    <CircleDot className="h-3.5 w-3.5" />
                  ) : (
                    meta.step
                  )}
                </span>

                <span
                  className={`mt-2 text-xs leading-snug font-medium transition-colors ${
                    isActionCurrent
                      ? 'text-amber-800'
                      : isCurrent
                        ? 'text-slate-900'
                        : isCompleted
                          ? 'text-slate-700'
                          : 'text-slate-400 group-hover:text-slate-600'
                  }`}
                >
                  {meta.shortLabel}
                </span>

                {isCurrent && meta.buyerActionRequired && (
                  <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Нужно действие
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      {/* Mobile compact vertical stepper */}
      <ol className="md:hidden space-y-2.5">
        {ORDER_STATUS_SEQUENCE.map((statusId) => {
          const meta = ORDER_STATUS_META[statusId];
          const isCompleted = meta.step < activeStep;
          const isCurrent = meta.step === activeStep;
          const isActionCurrent = isCurrent && meta.buyerActionRequired;

          return (
            <li key={statusId}>
              <button
                type="button"
                onClick={() => onSelectStatus?.(statusId)}
                className={`w-full flex items-start gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                  isActionCurrent
                    ? 'bg-amber-50/80 ring-1 ring-amber-200'
                    : isCurrent
                      ? 'bg-blue-50/70 ring-1 ring-blue-200'
                      : 'hover:bg-slate-50'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                    isCompleted
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : isActionCurrent
                        ? 'border-amber-500 bg-white text-amber-700'
                        : isCurrent
                          ? 'border-blue-600 bg-white text-blue-700'
                          : 'border-slate-300 bg-white text-slate-400'
                  }`}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : meta.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm font-medium ${
                        isCurrent ? 'text-slate-900' : isCompleted ? 'text-slate-700' : 'text-slate-400'
                      }`}
                    >
                      {meta.label}
                    </span>
                    {isCurrent && meta.buyerActionRequired && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Нужно действие
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
