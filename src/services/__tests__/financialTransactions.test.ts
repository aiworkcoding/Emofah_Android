import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canClassifyAsRevenue,
  type SharedFinancialTransaction,
} from '../financialBalance.ts';
import {
  captureFinancialTransaction,
  fetchSharedTransactions,
} from '../financialTransactions.ts';
import { fetchLiveSupabaseCatalog } from '../productCatalog.ts';

function makeTx(overrides: Partial<SharedFinancialTransaction> = {}): SharedFinancialTransaction {
  return {
    id: 'tx-1',
    clientEventId: 'ev-1',
    eventType: 'MPESA_SMS_EVENT',
    direction: 'INFLOW',
    amount: 1200,
    currency: 'KES',
    classificationStatus: 'PENDING_CLASSIFICATION',
    referenceCode: 'QG123456',
    channel: 'RECEIVED_MONEY',
    counterparty: 'JANE DOE',
    counterpartyAccount: '254712345678',
    transactionCost: null,
    newBalance: null,
    occurredText: null,
    rawEvidence: 'Confirmed',
    parseStatus: 'PARSED',
    source: 'MPESA_SMS',
    actorId: 'staff_1',
    deviceId: 'android_1',
    notes: null,
    occurredAt: '2026-11-23T09:00:00.000Z',
    createdAt: '2026-11-23T09:00:01.000Z',
    updatedAt: null,
    linkedSaleId: null,
    linkedClientSaleId: null,
    linkedServiceId: null,
    linkedClientServiceId: null,
    linkedProductId: null,
    linkedProductName: null,
    linkedQuantity: null,
    classificationNote: null,
    classifiedAt: null,
    classifiedBy: null,
    classifiedDevice: null,
    excludesFromBalance: false,
    serviceUnitPrice: null,
    serviceDiscountAmount: null,
    serviceTotalRevenue: null,
    serviceType: null,
    serviceLabel: null,
    saleTotalPrice: null,
    saleQtySold: null,
    ...overrides,
  };
}

describe('Forensic financial and catalog repairs', { concurrency: false }, () => {
  it('canClassifyAsRevenue permits customer inflows and rejects outflows, transfers, deposits, and reversals', () => {
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'RECEIVED_MONEY' })), true);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'Received Money' })), true);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'OUTFLOW', channel: 'Paybill' })), false);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'TRANSFER', channel: 'SEND_MONEY' })), false);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'CASH_DEPOSIT' })), false);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'DEPOSIT' })), false);
    assert.equal(canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'REVERSAL' })), false);
    assert.equal(
      canClassifyAsRevenue(makeTx({ direction: 'INFLOW', channel: 'RECEIVED_MONEY', classificationStatus: 'BUSINESS_PRODUCT' })),
      false
    );
  });

  it('fetchSharedTransactions preserves authoritative server balance summary beyond bounded list limit', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          transactions: [
            {
              id: 'srv-1',
              direction: 'INFLOW',
              amount: 1000,
              classification_status: 'BUSINESS_PRODUCT',
              sale_total_price: 1000,
              excludes_from_balance: false,
            },
          ],
          recent_sales: [],
          history: [],
          summary: {
            business_balance: 95000,
            business_product_net: 70000,
            business_product_count: 250,
            business_service_net: 25000,
            business_service_count: 80,
            pending_count: 4,
            pending_excluded_amount: 5500,
            non_business_count: 3,
            non_business_excluded_amount: 2100,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    try {
      const snapshot = await fetchSharedTransactions(1);
      assert.equal(snapshot.transactions.length, 1);
      assert.equal(snapshot.serverSummary?.businessBalance, 95000);
      assert.equal(snapshot.summary.businessBalance, 95000);
      assert.equal(snapshot.summary.businessProductCount, 250);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('captureFinancialTransaction rejects with real Error instead of returning synthetic row and sends deterministic idempotency key', async () => {
    const originalFetch = globalThis.fetch;
    let capturedBody: Record<string, unknown> = {};

    globalThis.fetch = (async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ message: 'Permission denied' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await assert.rejects(
        () =>
          captureFinancialTransaction({
            amount: 1500,
            referenceCode: 'ab12cd34',
          }),
        /Permission denied/
      );
      assert.equal(capturedBody.p_idempotency_key, 'cap-ref-AB12CD34');
    } finally {
      globalThis.fetch = originalFetch;
    }

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 'REJECTED', message: 'Invalid amount' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    try {
      await assert.rejects(
        () => captureFinancialTransaction({ amount: 0, clientEventId: 'ev-fixed-1' }),
        /Invalid amount/
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('fetchLiveSupabaseCatalog paginates beyond 1000 products cleanly', async () => {
    const originalFetch = globalThis.fetch;
    const requestedUrls: string[] = [];

    const makeRow = (id: number) => ({
      id,
      name: `Product ${id}`,
      qty: 5,
      sell_price: 100,
      buy_price: 60,
      image_url: null,
      category: 'Stationery',
      created_at: null,
      description: null,
      discount_price: 0,
      is_featured: false,
    });

    globalThis.fetch = (async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('offset=0')) {
        const page1 = Array.from({ length: 1000 }, (_, idx) => makeRow(idx + 1));
        return new Response(JSON.stringify(page1), { status: 200 });
      }
      if (url.includes('offset=1000')) {
        const page2 = [makeRow(1001), makeRow(1002)];
        return new Response(JSON.stringify(page2), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    }) as typeof fetch;

    try {
      const result = await fetchLiveSupabaseCatalog();
      assert.equal(result.fromCache, false);
      assert.equal(result.products.length, 1002);
      assert.equal(requestedUrls.length, 2);
      assert.ok(requestedUrls[0].includes('limit=1000&offset=0'));
      assert.ok(requestedUrls[1].includes('limit=1000&offset=1000'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
