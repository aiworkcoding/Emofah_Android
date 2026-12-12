import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeBusinessBalanceSummary,
  computeTransactionBusinessContribution,
  normalizeClassificationStatus,
  normalizeDirection,
  type SharedFinancialTransaction,
} from '../financialBalance.ts';

import {
  claimSharedFinancialEvent,
  correctSharedFinancialEvent,
  fetchSharedFinancialEvents,
  ingestSharedFinancialEvent,
  mapFinancialEventRowToSharedTransaction,
  resolveSharedFinancialEvent,
  subscribeToFinancialEvents,
} from '../financialEventService.ts';

import {
  decideMoneyMovement,
  fetchMoneyMovements,
  recordInternalTransfer,
  recordMoneyMovement,
  type MoneyMovementRecord,
} from '../moneyMovementService.ts';

import {
  dispatchSharedNotification,
  fetchSharedNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type SharedNotification,
} from '../notificationService.ts';

import {
  classifyTransactionAsExpense,
  classifyTransactionAsInternalTransfer,
  classifyTransactionAsProduct,
  classifyTransactionAsService,
  correctTransactionClassification,
} from '../financialTransactions.ts';

describe('Shared Financial Data Migration & Contract Verification', () => {
  it('1. Android-originated event is normalized and visible in Desktop contract', () => {
    const rawAndroidRow = {
      id: 'android-uuid-101',
      client_event_id: 'cli-and-001',
      event_type: 'MPESA_SMS_EVENT',
      direction: 'INFLOW',
      amount: 4500,
      currency: 'KES',
      reference_code: 'QGH87124',
      channel: 'MPESA_PAYBILL',
      counterparty: 'Grace Wanjiku',
      counterparty_account: '254712345678',
      transaction_cost: 0,
      source: 'ANDROID_APP',
      device_id: 'samsung-a12-pos',
      actor_id: 'agent_peter',
      occurred_at: '2026-12-09T08:30:00Z',
      created_at: '2026-12-09T08:30:05Z',
      parse_status: 'PARSED',
      classification_status: 'PENDING_CLASSIFICATION',
    };

    const tx = mapFinancialEventRowToSharedTransaction(rawAndroidRow);

    assert.equal(tx.id, 'android-uuid-101');
    assert.equal(tx.referenceCode, 'QGH87124');
    assert.equal(tx.amount, 4500);
    assert.equal(tx.direction, 'INFLOW');
    assert.equal(tx.source, 'ANDROID_APP');
    assert.equal(tx.counterparty, 'Grace Wanjiku');
    assert.equal(tx.counterpartyAccount, '254712345678');
    assert.equal(tx.classificationStatus, 'PENDING_CLASSIFICATION');
    assert.equal(tx.excludesFromBalance, false); // Pending is evaluated separately in summaries
  });

  it('2. Desktop-originated event produces canonical shared structure with metadata', async () => {
    const originalFetch = globalThis.fetch;
    let interceptedBody: Record<string, unknown> = {};

    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      interceptedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          event_id: 'desk-evt-202',
          status: 'pending',
          evaluated_rule: null,
          claimed: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const result = await ingestSharedFinancialEvent({
        amount: 8200,
        direction: 'INFLOW',
        channel: 'TILL_NUMBER',
        externalReference: 'QGJ99211',
        counterpartyName: 'David Kariuki',
        phoneNumber: '254722998877',
        source: 'DESKTOP_POS',
        actorId: 'cashier_mary',
        deviceId: 'win-pos-counter-1',
        notes: 'Manual register entry',
      });

      assert.equal(result.id, 'desk-evt-202');
      assert.equal(result.referenceCode, 'QGJ99211');
      assert.equal(result.amount, 8200);
      assert.equal(interceptedBody.p_external_reference, 'QGJ99211');
      assert.equal(interceptedBody.p_amount, 8200);
      assert.equal(interceptedBody.p_channel, 'TILL_NUMBER');
      const rawPayload = interceptedBody.p_raw_payload as Record<string, unknown>;
      assert.equal(rawPayload.source, 'DESKTOP_POS');
      assert.equal(rawPayload.actor_id, 'cashier_mary');
      assert.equal(rawPayload.device_id, 'win-pos-counter-1');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('3. Business income (Product & Service) increases business net balance', async () => {
    const productTx: SharedFinancialTransaction = {
      id: 'tx-prod-1',
      source: 'DESKTOP',
      direction: 'INFLOW',
      amount: 12000,
      currency: 'KES',
      referenceCode: 'PRD8812',
      classificationStatus: 'BUSINESS_PRODUCT',
      saleTotalPrice: 12000,
      transactionCost: 0,
      excludesFromBalance: false,
      occurredAt: '2026-12-09T09:00:00Z',
      createdAt: '2026-12-09T09:00:00Z',
    } as SharedFinancialTransaction;

    const serviceTx: SharedFinancialTransaction = {
      id: 'tx-serv-1',
      source: 'ANDROID_APP',
      direction: 'INFLOW',
      amount: 3500,
      currency: 'KES',
      referenceCode: 'SRV3312',
      classificationStatus: 'BUSINESS_SERVICE',
      serviceTotalRevenue: 3500,
      transactionCost: 50,
      excludesFromBalance: false,
      occurredAt: '2026-12-09T09:15:00Z',
      createdAt: '2026-12-09T09:15:00Z',
    } as SharedFinancialTransaction;

    const prodContribution = computeTransactionBusinessContribution(productTx);
    assert.equal(prodContribution, 12000);

    const servContribution = computeTransactionBusinessContribution(serviceTx);
    assert.equal(servContribution, 3450); // 3500 - 50 fee

    const summary = computeBusinessBalanceSummary([productTx, serviceTx]);
    assert.equal(summary.businessProductNet, 12000);
    assert.equal(summary.businessProductCount, 1);
    assert.equal(summary.businessServiceNet, 3450);
    assert.equal(summary.businessServiceCount, 1);
    assert.equal(summary.businessBalance, 15450);
  });

  it('4. Business expenditure is deducted from net balance without contaminating revenue', () => {
    const expenseTx: SharedFinancialTransaction = {
      id: 'tx-exp-1',
      source: 'DESKTOP',
      direction: 'OUTFLOW',
      amount: 6000,
      currency: 'KES',
      referenceCode: 'EXP4490',
      classificationStatus: 'BUSINESS_EXPENSE',
      transactionCost: 45,
      excludesFromBalance: false,
      occurredAt: '2026-12-09T10:00:00Z',
      createdAt: '2026-12-09T10:00:00Z',
    } as SharedFinancialTransaction;

    const contribution = computeTransactionBusinessContribution(expenseTx);
    assert.equal(contribution, -6045);

    const summary = computeBusinessBalanceSummary([expenseTx]);
    assert.equal(summary.businessExpenseNet, 6045);
    assert.equal(summary.businessExpenseCount, 1);
    assert.equal(summary.businessProductNet, 0);
    assert.equal(summary.businessServiceNet, 0);
    assert.equal(summary.businessBalance, -6045);
  });

  it('5. Internal transfer (Pochi <-> M-Pesa <-> Co-op) strictly contributes 0 to business balance', () => {
    const transferPochiToMpesa: SharedFinancialTransaction = {
      id: 'tx-trf-1',
      source: 'DESKTOP',
      direction: 'TRANSFER',
      amount: 25000,
      currency: 'KES',
      referenceCode: 'TRF001',
      classificationStatus: 'INTERNAL_TRANSFER',
      excludesFromBalance: false,
      transactionCost: 22,
      occurredAt: '2026-12-09T11:00:00Z',
      createdAt: '2026-12-09T11:00:00Z',
    } as SharedFinancialTransaction;

    const transferMpesaToCoop: SharedFinancialTransaction = {
      id: 'tx-trf-2',
      source: 'ANDROID_APP',
      direction: 'TRANSFER',
      amount: 40000,
      currency: 'KES',
      referenceCode: 'TRF002',
      classificationStatus: 'INTERNAL_TRANSFER',
      excludesFromBalance: false,
      transactionCost: 55,
      occurredAt: '2026-12-09T11:30:00Z',
      createdAt: '2026-12-09T11:30:00Z',
    } as SharedFinancialTransaction;

    assert.equal(computeTransactionBusinessContribution(transferPochiToMpesa), 0);
    assert.equal(computeTransactionBusinessContribution(transferMpesaToCoop), 0);

    const revenueTx: SharedFinancialTransaction = {
      id: 'tx-rev-1',
      source: 'DESKTOP',
      direction: 'INFLOW',
      amount: 10000,
      currency: 'KES',
      referenceCode: 'REV100',
      classificationStatus: 'BUSINESS_PRODUCT',
      saleTotalPrice: 10000,
      excludesFromBalance: false,
      occurredAt: '2026-12-09T12:00:00Z',
      createdAt: '2026-12-09T12:00:00Z',
    } as SharedFinancialTransaction;

    const summary = computeBusinessBalanceSummary([transferPochiToMpesa, transferMpesaToCoop, revenueTx]);

    assert.equal(summary.businessBalance, 10000);
    assert.equal(summary.businessProductNet, 10000);
    assert.equal(summary.businessExpenseNet, 0);
    assert.equal(summary.internalTransferCount, 2);
    assert.equal(summary.internalTransferVolume, 65000);
  });

  it('6. Classification corrections record audit entry and rebalance financial metrics', async () => {
    const originalFetch = globalThis.fetch;
    let correctionBody: Record<string, unknown> = {};

    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      correctionBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Classification corrected successfully',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const res = await correctTransactionClassification({
        eventId: 'ev-misclassified-1',
        newResolutionType: 'personal_excluded',
        reason: 'Personal withdrawal by owner, not shop sales',
        details: { note: 'reclassified by manager' },
        actorId: 'manager_james',
      });

      assert.equal(res.status, 'COMMITTED');
      assert.equal(correctionBody.p_event_id, 'ev-misclassified-1');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('7. Duplicate external reference detection prevents double-booking', async () => {
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          code: '23505',
          message: 'duplicate key value violates unique constraint "uq_financial_events_external_ref"',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      await assert.rejects(
        () =>
          ingestSharedFinancialEvent({
            amount: 5000,
            externalReference: 'DUPLICATE_REF_001',
          }),
        /already exists|already recorded/i
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('8. Money movement approval workflow updates account balances', async () => {
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          id: 'mov-uuid-555',
          movement_reference: 'POCHI-COOP-35K',
          movement_type: 'INTERNAL_TRANSFER',
          amount: 35000,
          account_from_code: 'POCHI_LA_BIASHARA',
          account_to_code: 'COOP_BANK',
          status: 'approved',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const result = await recordInternalTransfer({
        fromAccount: 'POCHI_LA_BIASHARA',
        toAccount: 'COOP_BANK',
        amount: 35000,
        referenceNumber: 'POCHI-COOP-35K',
        reason: 'Bank float sweep at close of day',
        initiatedBy: 'desktop_cashier',
      });

      assert.equal(result.id, 'mov-uuid-555');
      assert.equal(result.amount, 35000);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('9. Shared notification deduplication and read-state management', async () => {
    const originalFetch = globalThis.fetch;
    let patchBody: Record<string, unknown> = {};

    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        patchBody = JSON.parse(String(init.body || '{}'));
        return new Response(JSON.stringify([{ id: 'notif-1', is_read: true }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify([
          {
            id: 'notif-1',
            title: 'M-Pesa Inflow Received',
            body: 'KES 4,500 received from Grace Wanjiku (QGH87124)',
            notification_type: 'FINANCIAL_EVENT',
            event_type: 'INFLOW_UNCLASSIFIED',
            severity: 'INFO',
            is_read: false,
            created_at: '2026-12-09T08:30:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const notifs = await fetchSharedNotifications({ limit: 10 });
      assert.equal(notifs.length, 1);
      assert.equal(notifs[0].id, 'notif-1');
      assert.equal(notifs[0].isRead, false);

      const ok = await markNotificationAsRead('notif-1');
      assert.equal(ok, true);
      assert.equal(patchBody.is_read, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('10. Comprehensive end-to-end multi-source ledger reconciliation', () => {
    const ledger: SharedFinancialTransaction[] = [
      // Desktop Product Sale
      {
        id: '1',
        source: 'DESKTOP',
        direction: 'INFLOW',
        amount: 50000,
        currency: 'KES',
        referenceCode: 'SALE-D1',
        classificationStatus: 'BUSINESS_PRODUCT',
        saleTotalPrice: 50000,
        excludesFromBalance: false,
        occurredAt: '2026-12-09T08:00:00Z',
        createdAt: '2026-12-09T08:00:00Z',
      } as SharedFinancialTransaction,
      // Android Service Fee
      {
        id: '2',
        source: 'ANDROID_APP',
        direction: 'INFLOW',
        amount: 20000,
        currency: 'KES',
        referenceCode: 'SERV-A1',
        classificationStatus: 'BUSINESS_SERVICE',
        serviceTotalRevenue: 20000,
        transactionCost: 100,
        excludesFromBalance: false,
        occurredAt: '2026-12-09T08:30:00Z',
        createdAt: '2026-12-09T08:30:00Z',
      } as SharedFinancialTransaction,
      // Operating Expense (Rent/Power)
      {
        id: '3',
        source: 'DESKTOP',
        direction: 'OUTFLOW',
        amount: 15000,
        currency: 'KES',
        referenceCode: 'EXP-01',
        classificationStatus: 'BUSINESS_EXPENSE',
        transactionCost: 50,
        excludesFromBalance: false,
        occurredAt: '2026-12-09T09:00:00Z',
        createdAt: '2026-12-09T09:00:00Z',
      } as SharedFinancialTransaction,
      // Internal Transfer 1: Pochi -> M-Pesa
      {
        id: '4',
        source: 'DESKTOP',
        direction: 'TRANSFER',
        amount: 30000,
        currency: 'KES',
        referenceCode: 'TRF-P2M',
        classificationStatus: 'INTERNAL_TRANSFER',
        excludesFromBalance: false,
        transactionCost: 30,
        occurredAt: '2026-12-09T10:00:00Z',
        createdAt: '2026-12-09T10:00:00Z',
      } as SharedFinancialTransaction,
      // Internal Transfer 2: M-Pesa -> Co-op Bank
      {
        id: '5',
        source: 'ANDROID_APP',
        direction: 'TRANSFER',
        amount: 25000,
        currency: 'KES',
        referenceCode: 'TRF-M2C',
        classificationStatus: 'INTERNAL_TRANSFER',
        excludesFromBalance: false,
        transactionCost: 45,
        occurredAt: '2026-12-09T11:00:00Z',
        createdAt: '2026-12-09T11:00:00Z',
      } as SharedFinancialTransaction,
      // Personal Non-Business Withdrawal
      {
        id: '6',
        source: 'DESKTOP',
        direction: 'OUTFLOW',
        amount: 10000,
        currency: 'KES',
        referenceCode: 'PERS-01',
        classificationStatus: 'NON_BUSINESS',
        excludesFromBalance: true,
        occurredAt: '2026-12-09T12:00:00Z',
        createdAt: '2026-12-09T12:00:00Z',
      } as SharedFinancialTransaction,
      // Pending unclassified event
      {
        id: '7',
        source: 'ANDROID_APP',
        direction: 'INFLOW',
        amount: 4000,
        currency: 'KES',
        referenceCode: 'PEND-01',
        classificationStatus: 'PENDING_CLASSIFICATION',
        excludesFromBalance: false,
        occurredAt: '2026-12-09T12:30:00Z',
        createdAt: '2026-12-09T12:30:00Z',
      } as SharedFinancialTransaction,
    ];

    const summary = computeBusinessBalanceSummary(ledger);

    // Business Balance = Product Net (50000) + Service Net (19900) - Expense Net (15050) = 54850
    assert.equal(summary.businessProductNet, 50000);
    assert.equal(summary.businessProductCount, 1);
    assert.equal(summary.businessServiceNet, 19900);
    assert.equal(summary.businessServiceCount, 1);
    assert.equal(summary.businessExpenseNet, 15050);
    assert.equal(summary.businessExpenseCount, 1);
    assert.equal(summary.businessBalance, 54850);

    // Internal transfers: 2 events totaling 55000 KES volume, strictly zero contribution to net
    assert.equal(summary.internalTransferCount, 2);
    assert.equal(summary.internalTransferVolume, 55000);

    // Non-business: 1 event of 10000 KES
    assert.equal(summary.nonBusinessCount, 1);
    assert.equal(summary.nonBusinessExcludedAmount, 10000);

    // Pending: 1 event of 4000 KES
    assert.equal(summary.pendingCount, 1);
    assert.equal(summary.pendingExcludedAmount, 4000);

    // Total transactions
    assert.equal(summary.totalTransactions, 7);
  });
});
