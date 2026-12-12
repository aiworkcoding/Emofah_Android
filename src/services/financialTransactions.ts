/**
 * Financial Transactions Service — Adapter and Bridge layer.
 * Delegates to canonical public.financial_events via financialEventService.ts,
 * preserving backward-compatible interfaces for legacy callers while enforcing
 * the shared contract across Android, Desktop, and E-commerce.
 */

import {
  computeBusinessBalanceSummary,
  type BusinessBalanceSummary,
  type ClassificationHistoryEntry,
  type RecentSaleOption,
  type SharedFinancialTransaction,
} from './financialBalance.ts';

import {
  claimSharedFinancialEvent,
  correctSharedFinancialEvent,
  fetchSharedFinancialEvents,
  ingestSharedFinancialEvent,
  mapFinancialEventRowToSharedTransaction,
  resolveSharedFinancialEvent,
  subscribeToFinancialEvents,
  type ClassificationActionResult,
  type RealtimeSubscriptionHandle,
  type SharedFinancialEventsSnapshot,
} from './financialEventService.ts';

import { supabaseConfig } from './supabaseConfig.ts';

const SUPABASE_URL = supabaseConfig.getUrl();

function supabaseHeaders(): Record<string, string> {
  return supabaseConfig.getHeaders();
}

export type { ClassificationActionResult, RealtimeSubscriptionHandle };
export type SharedTransactionsSnapshot = SharedFinancialEventsSnapshot;

export const mapRawEventRow = mapFinancialEventRowToSharedTransaction;

/**
 * Fetch financial events using the canonical shared financial event service.
 */
export async function fetchSharedTransactions(
  limit = 150
): Promise<SharedTransactionsSnapshot> {
  return fetchSharedFinancialEvents(limit);
}

/**
 * Classifies an event as a Business Product Sale.
 */
export async function classifyTransactionAsProduct(params: {
  eventId: string;
  productId?: number | null;
  quantity?: number;
  existingSaleId?: number | null;
  unitSellPrice?: number | null;
  paymentMethod?: 'CASH' | 'MPESA' | 'BANK';
  note?: string | null;
  actorId?: string;
  deviceId?: string;
  idempotencyKey?: string;
}): Promise<ClassificationActionResult> {
  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: 'matched_sale',
    details: {
      sale_id: params.existingSaleId ?? null,
      product_id: params.productId ?? null,
      quantity: params.quantity ?? 1,
      unit_price: params.unitSellPrice ?? null,
      payment_method: params.paymentMethod || 'MPESA',
      notes: params.note || null,
      idempotency_key: params.idempotencyKey,
    },
    resolverId: params.actorId || 'desktop_operator',
  });
}

/**
 * Classifies an event as Business Service Revenue.
 */
export async function classifyTransactionAsService(params: {
  eventId: string;
  serviceType: string;
  serviceLabel?: string | null;
  quantityOrDuration: number;
  unitLabel?: string;
  unitPrice?: number | null;
  discountAmount?: number;
  note?: string | null;
  actorId?: string;
  deviceId?: string;
  idempotencyKey?: string;
}): Promise<ClassificationActionResult> {
  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: 'service',
    details: {
      service_type: params.serviceType,
      service_label: params.serviceLabel ?? params.serviceType,
      quantity_or_duration: params.quantityOrDuration,
      unit_label: params.unitLabel || 'units',
      unit_price: params.unitPrice ?? null,
      discount_amount: params.discountAmount ?? 0,
      notes: params.note || null,
      idempotency_key: params.idempotencyKey,
    },
    resolverId: params.actorId || 'desktop_operator',
  });
}

/**
 * Classifies an outflow as Business Expenditure (Operating Expense).
 */
export async function classifyTransactionAsExpense(params: {
  eventId: string;
  category: string;
  subcategory?: string | null;
  payeeName?: string | null;
  description?: string | null;
  amount?: number;
  actorId?: string;
  idempotencyKey?: string;
}): Promise<ClassificationActionResult> {
  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: 'expense',
    details: {
      category: params.category,
      subcategory: params.subcategory || null,
      payee_name: params.payeeName || 'Vendor',
      description: params.description || 'Business Operating Expense',
      amount: params.amount,
      idempotency_key: params.idempotencyKey,
    },
    resolverId: params.actorId || 'desktop_operator',
  });
}

/**
 * Classifies a movement as Internal Account-to-Account Transfer.
 * Examples:
 * - Pochi la Biashara -> M-Pesa Float
 * - M-Pesa Float -> Co-op Bank
 * Enforces that internal transfers do NOT alter business income or expenditure totals.
 */
export async function classifyTransactionAsInternalTransfer(params: {
  eventId: string;
  sourceAccount: string;
  destinationAccount: string;
  notes?: string | null;
  actorId?: string;
  idempotencyKey?: string;
}): Promise<ClassificationActionResult> {
  if (params.sourceAccount === params.destinationAccount) {
    return {
      status: 'REJECTED',
      message: 'Source and destination accounts must be distinct.',
    };
  }

  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: 'internal_transfer',
    details: {
      source_account: params.sourceAccount,
      destination_account: params.destinationAccount,
      notes: params.notes || null,
      idempotency_key: params.idempotencyKey,
    },
    resolverId: params.actorId || 'desktop_operator',
  });
}

/**
 * Classifies a transaction as Personal / Non-Business.
 */
export async function classifyTransactionAsNonBusiness(params: {
  eventId: string;
  reason?: string | null;
  actorId?: string;
  deviceId?: string;
  idempotencyKey?: string;
}): Promise<ClassificationActionResult> {
  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: 'personal_excluded',
    details: {
      reason: params.reason || 'Personal / Non-Business Transaction',
      idempotency_key: params.idempotencyKey,
    },
    resolverId: params.actorId || 'desktop_operator',
  });
}

/**
 * Reclassifies an already classified transaction with full audit trail.
 */
export async function correctTransactionClassification(params: {
  eventId: string;
  newResolutionType: 'matched_sale' | 'service' | 'expense' | 'internal_transfer' | 'personal_excluded';
  reason: string;
  details: Record<string, unknown>;
  actorId?: string;
}): Promise<ClassificationActionResult> {
  return correctSharedFinancialEvent(params);
}

/**
 * Optimistic concurrency lock: Claims an event for classification review.
 */
export async function claimTransactionForReview(
  eventId: string,
  claimantId: string
): Promise<{ success: boolean; message?: string }> {
  return claimSharedFinancialEvent(eventId, claimantId);
}

/**
 * Connects to Supabase Realtime channel for live updates.
 */
export function subscribeToTransactionUpdates(options: {
  onChange: () => void;
  onConnectionChange?: (connected: boolean) => void;
}): RealtimeSubscriptionHandle {
  return subscribeToFinancialEvents(options);
}

/**
 * Captures an incoming or outgoing M-Pesa/Bank transaction into Supabase.
 * Sends deterministic idempotency key and triggers bidirectional bridge.
 */
export async function captureFinancialTransaction(params: {
  amount: number;
  direction?: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  referenceCode?: string | null;
  channel?: string | null;
  counterparty?: string | null;
  counterpartyAccount?: string | null;
  transactionCost?: number | null;
  newBalance?: number | null;
  rawEvidence?: string | null;
  source?: string;
  actorId?: string;
  deviceId?: string;
  notes?: string | null;
  clientEventId?: string;
  idempotencyKey?: string;
}): Promise<SharedFinancialTransaction> {
  const clientEventId =
    params.clientEventId ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ev-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

  const direction = params.direction || 'INFLOW';
  const occurredAt = new Date().toISOString();
  const refCode =
    params.referenceCode?.trim() ||
    `QG${Math.random().toString(36).substring(2, 6).toUpperCase()}${Math.floor(
      1000 + Math.random() * 9000
    )}`;
  const idempotencyKey =
    params.idempotencyKey?.trim() ||
    (params.referenceCode?.trim()
      ? `cap-ref-${params.referenceCode.trim().toUpperCase()}`
      : `cap-${clientEventId}`);
  const channel = params.channel || (direction === 'INFLOW' ? 'Received Money' : 'Paybill');
  const counterparty = params.counterparty || (direction === 'INFLOW' ? 'Customer' : 'Vendor');
  const occurredText = new Date().toLocaleTimeString();
  const rawEvidence = params.rawEvidence || `${refCode} Confirmed. Ksh${params.amount} received.`;
  const source = params.source || 'DESKTOP_CAPTURE';
  const actorId = params.actorId || 'counter_agent';
  const deviceId = params.deviceId || 'desktop-pos-1';
  const notes = params.notes || 'Automatically recorded awaiting classification';

  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/record_android_financial_event`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({
      p_client_event_id: clientEventId,
      p_idempotency_key: idempotencyKey,
      p_event_type: 'MPESA_SMS_EVENT',
      p_direction: direction,
      p_amount: params.amount,
      p_currency: 'KES',
      p_reference_code: refCode,
      p_channel: channel,
      p_counterparty: counterparty,
      p_counterparty_account: params.counterpartyAccount ?? null,
      p_transaction_cost: params.transactionCost ?? null,
      p_new_balance: params.newBalance ?? null,
      p_occurred_text: occurredText,
      p_raw_evidence: rawEvidence,
      p_parse_status: 'PARSED',
      p_source: source,
      p_actor_id: actorId,
      p_device_id: deviceId,
      p_notes: notes,
      p_occurred_at: occurredAt,
    }),
  });

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = `Failed to persist transaction (HTTP ${res.status}).`;
    try {
      const errJson = JSON.parse(rawText) as Record<string, unknown>;
      if (errJson?.message) errMsg = String(errJson.message);
    } catch {
      if (rawText.trim()) errMsg = rawText.trim();
    }
    throw new Error(errMsg);
  }

  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new Error('Invalid JSON returned by transaction capture.');
  }

  const rpcStatus = String(data.status || 'COMMITTED').toUpperCase();
  if (rpcStatus === 'REJECTED' || rpcStatus === 'UNAUTHORIZED_ROLE' || rpcStatus === 'INVALID_INPUT') {
    throw new Error(String(data.message || `Transaction capture rejected (${rpcStatus}).`));
  }

  const serverEventId = String(data.server_event_id || data.id || clientEventId);
  return {
    id: serverEventId,
    clientEventId,
    eventType: 'MPESA_SMS_EVENT',
    direction,
    amount: params.amount,
    currency: 'KES',
    classificationStatus: 'PENDING_CLASSIFICATION',
    referenceCode: refCode,
    channel,
    counterparty,
    counterpartyAccount: params.counterpartyAccount ?? null,
    transactionCost: params.transactionCost ?? null,
    newBalance: params.newBalance ?? null,
    occurredText,
    rawEvidence,
    parseStatus: 'PARSED',
    source,
    actorId,
    deviceId,
    notes,
    occurredAt,
    createdAt: occurredAt,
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
  };
}
