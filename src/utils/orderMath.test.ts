import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { computeOrderMetrics } from './orderMath.ts';
import type { OrderData } from '../types/order.ts';

const orderRaw = readFileSync(new URL('../../public/data/order.json', import.meta.url), 'utf8');
const order: OrderData = JSON.parse(orderRaw);

describe('Order 853933 data integrity', () => {
  it('has 10 total items with 9 matched and 1 pending', () => {
    const metrics = computeOrderMetrics(order.items);
    assert.equal(metrics.totalCount, 10);
    assert.equal(metrics.matchedCount, 9);
    assert.equal(metrics.pendingCount, 1);
    assert.equal(metrics.totalCount, order.totalCount);
    assert.equal(metrics.matchedCount, order.processedCount);
  });

  it('matches unitPrice * quantity = lineTotal for every matched item', () => {
    for (const item of order.items) {
      if (item.status === 'matched') {
        assert.notEqual(item.unitPriceKopecks, null, `Item ${item.id} must have unitPrice`);
        assert.notEqual(item.lineTotalKopecks, null, `Item ${item.id} must have lineTotal`);
        assert.equal(
          item.unitPriceKopecks! * item.quantity,
          item.lineTotalKopecks,
          `Line total mismatch on item ${item.id}`,
        );
      } else {
        assert.equal(item.unitPriceKopecks, null, `Pending item ${item.id} must not have price`);
        assert.equal(item.lineTotalKopecks, null, `Pending item ${item.id} must not have total`);
      }
    }
  });

  it('sums matched items to exactly 131 786 ₽ (13 178 600 kopecks)', () => {
    const metrics = computeOrderMetrics(order.items);
    assert.equal(metrics.matchedTotalKopecks, 13178600);
    assert.equal(metrics.matchedTotalKopecks, order.totalKopecks);
  });
});
