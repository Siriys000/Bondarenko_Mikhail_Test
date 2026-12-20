import { ArrowRight, CheckCircle2, Clock, PackageSearch, Search, Truck, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { OrderItem } from '../types/order';
import { formatRubFromKopecks } from '../utils/orderMath';
import { ToneBadge } from './ToneBadge';

type ItemFilter = 'all' | 'matched' | 'pending';

interface OrderItemsSectionProps {
  items: OrderItem[];
  matchedCount: number;
  pendingCount: number;
}

export function OrderItemsSection({ items, matchedCount, pendingCount }: OrderItemsSectionProps) {
  const [filter, setFilter] = useState<ItemFilter>('all');
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        item.clientName,
        item.supplierName ?? '',
        item.supplierSku ?? '',
        String(item.id),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [items, filter, query]);

  return (
    <section
      aria-labelledby="items-heading"
      className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
    >
      {/* Header + Filter bar */}
      <div className="border-b border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="items-heading" className="text-base sm:text-lg font-semibold text-slate-900">
              Товарные позиции
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              Для каждой строки показано исходное название из вашей заявки и подобранный товар
              поставщика.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            Показано {filteredItems.length} из {items.length}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
          {/* Segmented filter tabs */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start">
            <FilterTab
              active={filter === 'all'}
              onClick={() => setFilter('all')}
              label="Все"
              count={items.length}
            />
            <FilterTab
              active={filter === 'matched'}
              onClick={() => setFilter('matched')}
              label="Подобраны"
              count={matchedCount}
            />
            <FilterTab
              active={filter === 'pending'}
              onClick={() => setFilter('pending')}
              label="Ожидают"
              count={pendingCount}
              highlight={pendingCount > 0}
            />
          </div>

          {/* Search input */}
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по названию или артикулу"
              aria-label="Поиск по позициям"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty state */}
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <PackageSearch className="h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">Ничего не найдено</p>
          <p className="mt-1 text-xs text-slate-500">
            Попробуйте изменить фильтр или поисковый запрос.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
            className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pl-5 pr-2 w-10">№</th>
                  <th className="py-3 px-3">Заявка клиента → Предложение поставщика</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap w-24">Кол-во</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap w-28">Цена</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap w-32">Сумма</th>
                  <th className="py-3 pl-3 pr-5 whitespace-nowrap w-48">Статус и срок отгрузки</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isPending = item.status === 'pending';
                  return (
                    <tr
                      key={item.id}
                      className={`align-top transition-colors ${
                        isPending
                          ? 'bg-amber-50/45 hover:bg-amber-50/70'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-4 pl-5 pr-2 text-xs font-medium text-slate-400 tabular-nums">
                        {item.id}
                      </td>

                      <td className="py-4 px-3">
                        <div className="space-y-1.5 max-w-xl">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              В вашей заявке
                            </span>
                            <p className="text-sm font-medium leading-snug text-slate-900">
                              {item.clientName}
                            </p>
                          </div>

                          {isPending ? (
                            <div className="flex items-start gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/80 px-2.5 py-2 text-xs text-amber-900">
                              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                              <span>
                                Поставщик и цена ещё подбираются менеджером. Позиция не включена в
                                текущий предварительный итог.
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-start gap-2 rounded-lg bg-slate-50/90 px-2.5 py-1.5 ring-1 ring-slate-200/70">
                              <ArrowRight
                                aria-hidden="true"
                                className="mt-1 h-3.5 w-3.5 shrink-0 text-blue-500"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                                    Подобрано
                                  </span>
                                  {item.supplierSku && (
                                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                                      {item.supplierSku}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[13px] leading-snug text-slate-700">
                                  {item.supplierName}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-3 text-right text-sm font-medium text-slate-800 whitespace-nowrap tabular-nums">
                        {item.quantity} {item.unit}
                      </td>

                      <td className="py-4 px-3 text-right text-sm whitespace-nowrap tabular-nums">
                        {item.unitPriceKopecks !== null ? (
                          <span className="text-slate-700">
                            {formatRubFromKopecks(item.unitPriceKopecks)}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-800">Уточняется</span>
                        )}
                      </td>

                      <td className="py-4 px-3 text-right text-sm whitespace-nowrap tabular-nums">
                        {item.lineTotalKopecks !== null ? (
                          <span className="font-semibold text-slate-900">
                            {formatRubFromKopecks(item.lineTotalKopecks)}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-800">После подбора</span>
                        )}
                      </td>

                      <td className="py-4 pl-3 pr-5">
                        {isPending ? (
                          <div className="space-y-1.5">
                            <ToneBadge tone="amber" dot>
                              Ожидает подбора
                            </ToneBadge>
                            <p className="text-xs text-slate-500">Срок будет указан позже</p>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Подобрано
                            </span>
                            {item.shippingEta && (
                              <p className="flex items-start gap-1.5 text-xs leading-snug text-slate-500">
                                <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span>{item.shippingEta}</span>
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden divide-y divide-slate-200">
            {filteredItems.map((item) => {
              const isPending = item.status === 'pending';
              return (
                <article
                  key={item.id}
                  className={`p-4 space-y-3 ${isPending ? 'bg-amber-50/45' : 'bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600 tabular-nums">
                        {item.id}
                      </span>
                      {isPending ? (
                        <ToneBadge tone="amber" dot>
                          Ожидает подбора
                        </ToneBadge>
                      ) : (
                        <ToneBadge tone="emerald">
                          <CheckCircle2 className="h-3 w-3" />
                          Подобрано
                        </ToneBadge>
                      )}
                    </div>
                    <span className="text-sm font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                      {item.quantity} {item.unit}
                    </span>
                  </div>

                  {/* Client name */}
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      В вашей заявке
                    </p>
                    <p className="mt-0.5 text-sm font-medium leading-snug text-slate-900">
                      {item.clientName}
                    </p>
                  </div>

                  {/* Supplier match */}
                  {isPending ? (
                    <div className="flex items-start gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/90 p-3 text-xs leading-relaxed text-amber-900">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        Позиция в работе у менеджера: подбираем поставщика, цену и срок отгрузки. В
                        текущую сумму 131 786 ₽ не включена.
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ArrowRight className="h-3.5 w-3.5 text-blue-500" />
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                          Товар поставщика
                        </span>
                        {item.supplierSku && (
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                            {item.supplierSku}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] leading-snug text-slate-700">{item.supplierName}</p>
                    </div>
                  )}

                  {/* Price & ETA row */}
                  <div className="flex flex-wrap items-end justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Truck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{item.shippingEta ?? 'Срок после подбора'}</span>
                    </div>

                    <div className="text-right tabular-nums">
                      {item.lineTotalKopecks !== null && item.unitPriceKopecks !== null ? (
                        <>
                          <p className="text-[11px] text-slate-500">
                            {formatRubFromKopecks(item.unitPriceKopecks)} × {item.quantity}{' '}
                            {item.unit}
                          </p>
                          <p className="text-base font-semibold text-slate-900">
                            {formatRubFromKopecks(item.lineTotalKopecks)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-[11px] text-amber-800 font-medium">Цена уточняется</p>
                          <p className="text-sm font-semibold text-amber-900">После подбора</p>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

interface FilterTabProps {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  highlight?: boolean;
}

function FilterTab({ active, onClick, label, count, highlight = false }: FilterTabProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
        active
          ? 'bg-white text-slate-900 shadow-xs'
          : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
          active
            ? highlight
              ? 'bg-amber-100 text-amber-800'
              : 'bg-slate-100 text-slate-700'
            : highlight
              ? 'bg-amber-100/80 text-amber-800'
              : 'bg-slate-200/70 text-slate-600'
        }`}
      >
        {count}
      </span>
    </button>
  );
}
