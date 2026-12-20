import type { OrderItem } from '../types/order';

const currencyFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatRubFromKopecks(kopecks: number): string {
  const rubles = kopecks / 100;
  return `${currencyFormatter.format(rubles)} ₽`;
}

export interface OrderSummaryMetrics {
  totalCount: number;
  matchedCount: number;
  pendingCount: number;
  matchedTotalKopecks: number;
  totalUnitsMatched: number;
  totalUnitsPending: number;
  etaGroups: Array<{ eta: string; count: number }>;
  progressPercent: number;
}

export function computeOrderMetrics(items: OrderItem[]): OrderSummaryMetrics {
  let matchedCount = 0;
  let pendingCount = 0;
  let matchedTotalKopecks = 0;
  let totalUnitsMatched = 0;
  let totalUnitsPending = 0;
  const etaMap = new Map<string, number>();

  for (const item of items) {
    if (item.status === 'matched') {
      matchedCount += 1;
      totalUnitsMatched += item.quantity;
      if (item.lineTotalKopecks !== null) {
        matchedTotalKopecks += item.lineTotalKopecks;
      }
      if (item.shippingEta) {
        etaMap.set(item.shippingEta, (etaMap.get(item.shippingEta) ?? 0) + 1);
      }
    } else {
      pendingCount += 1;
      totalUnitsPending += item.quantity;
    }
  }

  const totalCount = items.length;
  const progressPercent = totalCount === 0 ? 0 : Math.round((matchedCount / totalCount) * 100);
  const etaGroups = Array.from(etaMap.entries())
    .map(([eta, count]) => ({ eta, count }))
    .sort((a, b) => a.eta.localeCompare(b.eta, 'ru'));

  return {
    totalCount,
    matchedCount,
    pendingCount,
    matchedTotalKopecks,
    totalUnitsMatched,
    totalUnitsPending,
    etaGroups,
    progressPercent,
  };
}

export function pluralizePositions(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'позиция';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позиции';
  return 'позиций';
}

export function resolvePublicAssetUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || './';
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}
