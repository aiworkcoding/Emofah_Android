import {
  computeBusinessBalanceSummary,
  normalizeClassificationStatus,
  normalizeDirection,
  type BusinessBalanceSummary,
  type ClassificationHistoryEntry,
  type ClassificationStatus,
  type RecentSaleOption,
  type SharedFinancialTransaction,
} from './financialBalance.ts';
import { supabaseConfig } from './supabaseConfig.ts';

const SUPABASE_URL = supabaseConfig.getUrl();

function supabaseHeaders(): Record<string, string> {
  return supabaseConfig.getHeaders();
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export interface CanonicalFinancialEvent {
  id: string;
  channel: string;
  direction: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  externalReference: string;
  amount: number;
  currency: string;
  phoneNumber: string | null;
  counterpartyName: string | null;
  paybillNumber: string | null;
  tillNumber: string | null;
  accountNumber: string | null;
  rawPayload: Record<string, unknown>;
  eventTimestamp: string;
  status: string;
  matchedRuleId: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  resolutionMetadata: Record<string, unknown>;
  linkedSaleId: number | null;
  linkedExpenseId: string | null;
  linkedServiceSaleId: string | null;
  linkedTransferId: string | null;
  linkedSupplierInvoiceId: string | null;
  source: string;
  actorId: string | null;
  deviceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function mapFinancialEventRowToSharedTransaction(
  raw: Record<string, unknown>
): SharedFinancialTransaction {
  const rawStatus = raw.status ? String(raw.status) : raw.classification_status ? String(raw.classification_status) : 'pending';
  const excludesFromBalance = Boolean(raw.excludes_from_balance) || rawStatus === 'personal_excluded' || rawStatus === 'NON_BUSINESS';
  const classificationStatus = normalizeClassificationStatus(rawStatus, excludesFromBalance);
  const direction = normalizeDirection(raw.direction ? String(raw.direction) : 'INFLOW');
  const amount = Number(raw.amount) || 0;
  const resMeta = (raw.resolution_metadata && typeof raw.resolution_metadata === 'object' ? raw.resolution_metadata : {}) as Record<string, unknown>;
  const rawPayload = (raw.raw_payload && typeof raw.raw_payload === 'object' ? raw.raw_payload : {}) as Record<string, unknown>;

  const occurredAt = String(raw.event_timestamp || raw.occurred_at || raw.created_at || new Date().toISOString());
  const refCode = raw.external_reference ? String(raw.external_reference) : raw.reference_code ? String(raw.reference_code) : null;

  return {
    id: String(raw.id || ''),
    clientEventId: raw.client_event_id ? String(raw.client_event_id) : (rawPayload.client_event_id ? String(rawPayload.client_event_id) : null),
    eventType: String(raw.channel || raw.event_type || 'MPESA_SMS_EVENT'),
    direction,
    amount,
    currency: String(raw.currency || 'KES'),
    classificationStatus,
    referenceCode: refCode,
    channel: raw.channel ? String(raw.channel) : null,
    counterparty: raw.counterparty_name ? String(raw.counterparty_name) : (raw.counterparty ? String(raw.counterparty) : null),
    counterpartyAccount: raw.phone_number ? String(raw.phone_number) : (raw.counterparty_account ? String(raw.counterparty_account) : null),
    transactionCost: toNumberOrNull(raw.transaction_cost ?? resMeta.transaction_cost),
    newBalance: toNumberOrNull(raw.new_balance ?? resMeta.new_balance),
    occurredText: raw.occurred_text ? String(raw.occurred_text) : (rawPayload.occurred_text ? String(rawPayload.occurred_text) : null),
    rawEvidence: raw.raw_evidence ? String(raw.raw_evidence) : (rawPayload.raw_evidence ? String(rawPayload.raw_evidence) : null),
    parseStatus: raw.parse_status ? String(raw.parse_status) : 'PARSED',
    source: String(raw.source || rawPayload.source || 'DESKTOP'),
    actorId: raw.actor_id ? String(raw.actor_id) : (raw.resolved_by ? String(raw.resolved_by) : null),
    deviceId: raw.device_id ? String(raw.device_id) : (rawPayload.device_id ? String(rawPayload.device_id) : 'desktop-pos'),
    notes: raw.resolution_notes ? String(raw.resolution_notes) : (raw.notes ? String(raw.notes) : null),
    occurredAt,
    createdAt: String(raw.created_at || occurredAt),
    updatedAt: raw.updated_at ? String(raw.updated_at) : null,
    linkedSaleId: toNumberOrNull(raw.linked_sale_id),
    linkedClientSaleId: raw.linked_client_sale_id ? String(raw.linked_client_sale_id) : null,
    linkedServiceId: raw.linked_service_sale_id ? String(raw.linked_service_sale_id) : (raw.linked_service_id ? String(raw.linked_service_id) : null),
    linkedClientServiceId: raw.linked_client_service_id ? String(raw.linked_client_service_id) : null,
    linkedProductId: toNumberOrNull(raw.linked_product_id ?? resMeta.product_id),
    linkedProductName: raw.linked_product_name ? String(raw.linked_product_name) : (resMeta.product_name ? String(resMeta.product_name) : null),
    linkedQuantity: toNumberOrNull(raw.linked_quantity ?? resMeta.quantity),
    linkedExpenseId: raw.linked_expense_id ? String(raw.linked_expense_id) : null,
    linkedTransferId: raw.linked_transfer_id ? String(raw.linked_transfer_id) : null,
    classificationNote: raw.resolution_notes ? String(raw.resolution_notes) : (raw.classification_note ? String(raw.classification_note) : null),
    classifiedAt: raw.resolved_at ? String(raw.resolved_at) : (raw.classified_at ? String(raw.classified_at) : null),
    classifiedBy: raw.resolved_by ? String(raw.resolved_by) : (raw.classified_by ? String(raw.classified_by) : null),
    classifiedDevice: raw.classified_device ? String(raw.classified_device) : null,
    excludesFromBalance,
    serviceUnitPrice: toNumberOrNull(raw.service_unit_price ?? resMeta.unit_price),
    serviceDiscountAmount: toNumberOrNull(raw.service_discount_amount ?? resMeta.discount_amount),
    serviceTotalRevenue: toNumberOrNull(raw.service_total_revenue ?? resMeta.total_revenue),
    serviceType: raw.service_type ? String(raw.service_type) : (resMeta.service_type ? String(resMeta.service_type) : null),
    serviceLabel: raw.service_label ? String(raw.service_label) : (resMeta.service_label ? String(resMeta.service_label) : null),
    saleTotalPrice: toNumberOrNull(raw.sale_total_price ?? resMeta.sale_total_price),
    saleQtySold: toNumberOrNull(raw.sale_qty_sold ?? resMeta.sale_qty_sold),
    sourceAccount: resMeta.source_account ? String(resMeta.source_account) : (raw.source_account ? String(raw.source_account) : null),
    destinationAccount: resMeta.destination_account ? String(resMeta.destination_account) : (raw.destination_account ? String(raw.destination_account) : null),
    expenseCategory: resMeta.category ? String(resMeta.category) : (raw.category ? String(raw.category) : null),
    expensePayee: resMeta.payee_name ? String(resMeta.payee_name) : (raw.payee_name ? String(raw.payee_name) : null),
  };
}

export interface SharedFinancialEventsSnapshot {
  transactions: SharedFinancialTransaction[];
  recentSales: RecentSaleOption[];
  history: ClassificationHistoryEntry[];
  summary: BusinessBalanceSummary;
  serverSummary?: BusinessBalanceSummary;
  rpcDeployed: boolean;
  warning?: string;
}

export interface ClassificationActionResult {
  status:
    | 'COMMITTED'
    | 'DUPLICATE_IGNORED'
    | 'ALREADY_CLASSIFIED'
    | 'REJECTED'
    | 'ERROR';
  message: string;
  event?: SharedFinancialTransaction;
}

/**
 * Fetch financial events from canonical public.financial_events.
 * Falls back to public.android_financial_events or get_financial_transactions
 * if the canonical table is in transition.
 */
export async function fetchSharedFinancialEvents(
  limit = 150
): Promise<SharedFinancialEventsSnapshot> {
  // 1. Try querying canonical public.financial_events first
  try {
    const finEventsRes = await fetch(
      `${SUPABASE_URL}/rest/v1/financial_events?select=*&order=event_timestamp.desc&limit=${limit}`,
      { headers: supabaseHeaders() }
    );

    if (finEventsRes.ok) {
      const rawData = await finEventsRes.json();
      let rows: Record<string, unknown>[] = [];
      let parsedServerSummary: BusinessBalanceSummary | undefined;

      if (Array.isArray(rawData)) {
        rows = rawData;
      } else if (rawData && typeof rawData === 'object') {
        if (Array.isArray((rawData as Record<string, unknown>).transactions)) {
          rows = (rawData as Record<string, unknown>).transactions as Record<string, unknown>[];
        }
        const sObj = (rawData as Record<string, unknown>).summary as Record<string, unknown> | undefined;
        if (sObj && typeof sObj === 'object') {
          parsedServerSummary = {
            businessBalance: Number(sObj.business_balance) || 0,
            businessProductNet: Number(sObj.business_product_net) || 0,
            businessProductCount: Number(sObj.business_product_count) || 0,
            businessServiceNet: Number(sObj.business_service_net) || 0,
            businessServiceCount: Number(sObj.business_service_count) || 0,
            businessExpenseNet: Number(sObj.business_expense_net) || 0,
            businessExpenseCount: Number(sObj.business_expense_count) || 0,
            internalTransferCount: Number(sObj.internal_transfer_count) || 0,
            internalTransferVolume: Number(sObj.internal_transfer_volume) || 0,
            pendingCount: Number(sObj.pending_count) || 0,
            pendingExcludedAmount: Number(sObj.pending_excluded_amount) || 0,
            nonBusinessCount: Number(sObj.non_business_count) || 0,
            nonBusinessExcludedAmount: Number(sObj.non_business_excluded_amount) || 0,
            totalTransactions: rows.length,
          };
        }
      }

      const transactions = rows.map(mapFinancialEventRowToSharedTransaction);

      // Fetch recent sales for linking
      let recentSales: RecentSaleOption[] = [];
      try {
        const salesRes = await fetch(
          `${SUPABASE_URL}/rest/v1/sales?select=id,product_id,qty_sold,total_price,created_at,products(name)&order=created_at.desc&limit=50`,
          { headers: supabaseHeaders() }
        );
        if (salesRes.ok) {
          const salesRows = await salesRes.json();
          const salesList = Array.isArray(salesRows)
            ? salesRows
            : Array.isArray((salesRows as Record<string, unknown>)?.sales)
            ? ((salesRows as Record<string, unknown>).sales as Record<string, unknown>[])
            : [];
          recentSales = salesList.map((s) => {
            const productObj = s.products as Record<string, unknown> | undefined;
            return {
              saleId: Number(s.id) || 0,
              productId: Number(s.product_id) || 0,
              productName: String(productObj?.name || `Product #${s.product_id}`),
              qtySold: Number(s.qty_sold) || 0,
              totalPrice: Number(s.total_price) || 0,
              saleDate: String(s.created_at || ''),
              alreadyLinkedEventId: null,
            };
          });
        }
      } catch {
        // Safe fallback
      }

      // Fetch classification corrections / history
      let history: ClassificationHistoryEntry[] = [];
      try {
        const historyRes = await fetch(
          `${SUPABASE_URL}/rest/v1/financial_event_corrections?select=*&order=created_at.desc&limit=40`,
          { headers: supabaseHeaders() }
        );
        if (historyRes.ok) {
          const historyRows = await historyRes.json();
          const historyList = Array.isArray(historyRows)
            ? historyRows
            : Array.isArray((historyRows as Record<string, unknown>)?.corrections)
            ? ((historyRows as Record<string, unknown>).corrections as Record<string, unknown>[])
            : [];
          history = historyList.map((h) => ({
            id: String(h.id || ''),
            eventId: String(h.event_id || ''),
            previousStatus: h.previous_state ? (h.previous_state as Record<string, unknown>).status as string : null,
            newStatus: h.resulting_state ? (h.resulting_state as Record<string, unknown>).status as string : 'corrected',
            action: 'RECLASSIFIED',
            linkedProductId: null,
            linkedSaleId: null,
            linkedServiceId: null,
            note: String(h.reason || ''),
            actorId: String(h.actor || ''),
            deviceId: 'desktop-pos',
            metadata: (h.reversal_details && typeof h.reversal_details === 'object' ? h.reversal_details : {}) as Record<string, unknown>,
            createdAt: String(h.created_at || ''),
          }));
        }
      } catch {
        // Safe fallback
      }

      // Try server-side summary RPC if not already parsed
      let serverSummary: BusinessBalanceSummary | undefined = parsedServerSummary;
      if (!serverSummary) {
        try {
          const sumRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_shared_financial_summary`, {
            method: 'POST',
            headers: supabaseHeaders(),
            body: JSON.stringify({}),
          });
          if (sumRes.ok) {
            const sObj = await sumRes.json();
            if (sObj && typeof sObj === 'object' && ('business_balance' in sObj || 'summary' in sObj)) {
              const target = (sObj.summary && typeof sObj.summary === 'object') ? sObj.summary : sObj;
              serverSummary = {
                businessBalance: Number(target.business_balance) || 0,
                businessProductNet: Number(target.business_product_net) || 0,
                businessProductCount: Number(target.business_product_count) || 0,
                businessServiceNet: Number(target.business_service_net) || 0,
                businessServiceCount: Number(target.business_service_count) || 0,
                businessExpenseNet: Number(target.business_expense_net) || 0,
                businessExpenseCount: Number(target.business_expense_count) || 0,
                internalTransferCount: Number(target.internal_transfer_count) || 0,
                internalTransferVolume: Number(target.internal_transfer_volume) || 0,
                pendingCount: Number(target.pending_count) || 0,
                pendingExcludedAmount: Number(target.pending_excluded_amount) || 0,
                nonBusinessCount: Number(target.non_business_count) || 0,
                nonBusinessExcludedAmount: Number(target.non_business_excluded_amount) || 0,
                totalTransactions: transactions.length,
              };
            }
          }
        } catch {
          // Fall back to client computation
        }
      }

      const finalSummary = serverSummary ?? computeBusinessBalanceSummary(transactions);
      return {
        transactions,
        recentSales,
        history,
        summary: finalSummary,
        serverSummary,
        rpcDeployed: true,
      };
    }
  } catch {
    // Continue to legacy fallback
  }

  // Fallback: Query get_financial_transactions or android_financial_events
  return fallbackFetchSharedEvents(limit);
}

async function fallbackFetchSharedEvents(limit: number): Promise<SharedFinancialEventsSnapshot> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_financial_transactions`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({ p_limit: limit, p_status_filter: null }),
  });

  if (res.ok) {
    const data = await res.json();
    const rawTxs: Record<string, unknown>[] = Array.isArray(data.transactions) ? data.transactions : [];
    const transactions = rawTxs.map(mapFinancialEventRowToSharedTransaction);
    const rawSales: Record<string, unknown>[] = Array.isArray(data.recent_sales) ? data.recent_sales : [];
    const recentSales: RecentSaleOption[] = rawSales.map((s) => ({
      saleId: Number(s.sale_id) || 0,
      productId: Number(s.product_id) || 0,
      productName: String(s.product_name || `Product #${s.product_id}`),
      qtySold: Number(s.qty_sold) || 0,
      totalPrice: Number(s.total_price) || 0,
      saleDate: String(s.sale_date || ''),
      alreadyLinkedEventId: s.already_linked_event_id ? String(s.already_linked_event_id) : null,
    }));

    let serverSummary: BusinessBalanceSummary | undefined;
    const sObj = data.summary as Record<string, unknown> | undefined;
    if (sObj && typeof sObj === 'object') {
      serverSummary = {
        businessBalance: Number(sObj.business_balance) || 0,
        businessProductNet: Number(sObj.business_product_net) || 0,
        businessProductCount: Number(sObj.business_product_count) || 0,
        businessServiceNet: Number(sObj.business_service_net) || 0,
        businessServiceCount: Number(sObj.business_service_count) || 0,
        businessExpenseNet: Number(sObj.business_expense_net) || 0,
        businessExpenseCount: Number(sObj.business_expense_count) || 0,
        internalTransferCount: Number(sObj.internal_transfer_count) || 0,
        internalTransferVolume: Number(sObj.internal_transfer_volume) || 0,
        pendingCount: Number(sObj.pending_count) || 0,
        pendingExcludedAmount: Number(sObj.pending_excluded_amount) || 0,
        nonBusinessCount: Number(sObj.non_business_count) || 0,
        nonBusinessExcludedAmount: Number(sObj.non_business_excluded_amount) || 0,
        totalTransactions: transactions.length,
      };
    }

    return {
      transactions,
      recentSales,
      history: [],
      summary: serverSummary ?? computeBusinessBalanceSummary(transactions),
      serverSummary,
      rpcDeployed: true,
      warning: 'Using legacy get_financial_transactions endpoint. Deploy DESKTOP-SHARED-FINANCIAL-MIGRATION.sql in Backend Setup for full canonical contract.',
    };
  }

  // Final fallback: direct read from android_financial_events
  const fallbackRes = await fetch(
    `${SUPABASE_URL}/rest/v1/android_financial_events?select=*&order=occurred_at.desc&limit=${limit}`,
    { headers: supabaseHeaders() }
  );

  if (!fallbackRes.ok) {
    throw new Error('Failed to load shared financial events from Supabase. Verify backend connection in Settings.');
  }

  const rows: Record<string, unknown>[] = await fallbackRes.json();
  const transactions = rows.map(mapFinancialEventRowToSharedTransaction);
  return {
    transactions,
    recentSales: [],
    history: [],
    summary: computeBusinessBalanceSummary(transactions),
    rpcDeployed: false,
    warning: 'Shared canonical financial_events table not detected. Apply DESKTOP-SHARED-FINANCIAL-MIGRATION.sql.',
  };
}

/**
 * Ingests a new financial event into the shared system (Desktop originated or manual capture).
 * Uses canonical public.financial_events or public.ingest_and_evaluate_financial_event.
 */
export async function ingestSharedFinancialEvent(params: {
  amount: number;
  direction?: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  channel?: string;
  externalReference?: string | null;
  phoneNumber?: string | null;
  counterpartyName?: string | null;
  paybillNumber?: string | null;
  tillNumber?: string | null;
  accountNumber?: string | null;
  source?: string;
  actorId?: string;
  deviceId?: string;
  notes?: string | null;
}): Promise<SharedFinancialTransaction> {
  const direction = params.direction || 'INFLOW';
  const channel = params.channel || (direction === 'INFLOW' ? 'MPESA_SMS' : 'BANK_TRANSFER');
  const refCode =
    params.externalReference?.trim() ||
    `EM${Math.random().toString(36).substring(2, 6).toUpperCase()}${Math.floor(1000 + Math.random() * 9000)}`;

  // Try calling ingest_and_evaluate_financial_event RPC
  try {
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ingest_and_evaluate_financial_event`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_channel: channel,
        p_direction: direction.toLowerCase(),
        p_external_reference: refCode,
        p_amount: params.amount,
        p_phone_number: params.phoneNumber ?? null,
        p_counterparty_name: params.counterpartyName ?? null,
        p_paybill_number: params.paybillNumber ?? null,
        p_till_number: params.tillNumber ?? null,
        p_account_number: params.accountNumber ?? null,
        p_raw_payload: {
          source: params.source || 'DESKTOP',
          actor_id: params.actorId || 'desktop_cashier',
          device_id: params.deviceId || 'desktop-pos-1',
          notes: params.notes || null,
        },
      }),
    });

    if (rpcRes.ok) {
      const data = await rpcRes.json();
      if (data.is_duplicate) {
        throw new Error(`Transaction ${refCode} is already recorded in the system.`);
      }
      return mapFinancialEventRowToSharedTransaction({
        id: data.event_id,
        channel,
        direction,
        external_reference: refCode,
        amount: params.amount,
        currency: 'KES',
        status: data.status || 'pending',
        counterparty_name: params.counterpartyName,
        phone_number: params.phoneNumber,
        source: params.source || 'DESKTOP',
        created_at: new Date().toISOString(),
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already recorded')) {
      throw err;
    }
    // Fall back to direct REST insert
  }

  // Direct REST insert to public.financial_events
  const payload = {
    channel,
    direction,
    external_reference: refCode,
    amount: params.amount,
    currency: 'KES',
    phone_number: params.phoneNumber ?? null,
    counterparty_name: params.counterpartyName ?? (direction === 'INFLOW' ? 'Customer' : 'Vendor'),
    paybill_number: params.paybillNumber ?? null,
    till_number: params.tillNumber ?? null,
    account_number: params.accountNumber ?? null,
    raw_payload: {
      source: params.source || 'DESKTOP',
      actor_id: params.actorId || 'desktop_cashier',
      device_id: params.deviceId || 'desktop-pos-1',
      notes: params.notes || null,
    },
    status: 'pending',
    source: params.source || 'DESKTOP',
    actor_id: params.actorId || 'desktop_cashier',
    device_id: params.deviceId || 'desktop-pos-1',
    event_timestamp: new Date().toISOString(),
  };

  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/financial_events`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(),
      Prefer: 'return=representation',
    },
    body: JSON.stringify(payload),
  });

  if (!insertRes.ok) {
    const errText = await insertRes.text();
    if (errText.includes('duplicate key') || errText.includes('uq_financial_events')) {
      throw new Error(`Transaction with reference ${refCode} already exists.`);
    }
    throw new Error(`Failed to ingest financial event: ${errText || `HTTP ${insertRes.status}`}`);
  }

  const [insertedRow]: Record<string, unknown>[] = await insertRes.json();
  return mapFinancialEventRowToSharedTransaction(insertedRow);
}

/**
 * Optimistic concurrency lock: Claims an event for 60 seconds.
 */
export async function claimSharedFinancialEvent(
  eventId: string,
  claimantId: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_financial_event`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_event_id: eventId,
        p_claimant_id: claimantId,
      }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Graceful fallback
  }
  return { success: true };
}

/**
 * Resolves a pending financial event with one of the 5 canonical classifications:
 * 1. Business Product Income ('matched_sale')
 * 2. Business Service Income ('service')
 * 3. Business Expenditure ('expense')
 * 4. Internal Transfer ('internal_transfer') - Pochi <-> M-Pesa <-> Co-op Bank
 * 5. Personal / Non-Business ('personal_excluded')
 */
export async function resolveSharedFinancialEvent(params: {
  eventId: string;
  resolutionType: 'matched_sale' | 'service' | 'expense' | 'internal_transfer' | 'personal_excluded';
  details: Record<string, unknown>;
  resolverId?: string;
  saveAsRule?: boolean;
}): Promise<ClassificationActionResult> {
  const resolverId = params.resolverId || 'desktop_operator';

  // 1. Try public.resolve_financial_event RPC
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/resolve_financial_event`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_event_id: params.eventId,
        p_resolver_id: resolverId,
        p_resolution_type: params.resolutionType,
        p_details: params.details,
        p_save_as_rule: Boolean(params.saveAsRule),
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        return {
          status: 'COMMITTED',
          message: getResolutionSuccessMessage(params.resolutionType, params.details),
        };
      }
      return {
        status: 'REJECTED',
        message: String(data.message || 'Classification was rejected by backend rules.'),
      };
    }
  } catch {
    // Proceed to REST fallback
  }

  // 2. Direct REST update fallback
  const mappedStatus = params.resolutionType;
  const updatePayload: Record<string, unknown> = {
    status: mappedStatus,
    resolved_by: resolverId,
    resolved_at: new Date().toISOString(),
    resolution_notes: String(params.details.notes || params.details.reason || ''),
    resolution_metadata: params.details,
    claimed_by: null,
    claimed_at: null,
    updated_at: new Date().toISOString(),
  };

  if (params.resolutionType === 'matched_sale' && params.details.sale_id) {
    updatePayload.linked_sale_id = params.details.sale_id;
  }

  const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/financial_events?id=eq.${params.eventId}`, {
    method: 'PATCH',
    headers: {
      ...supabaseHeaders(),
      Prefer: 'return=representation',
    },
    body: JSON.stringify(updatePayload),
  });

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    return {
      status: 'ERROR',
      message: `Failed to persist classification: ${errText || `HTTP ${updateRes.status}`}`,
    };
  }

  return {
    status: 'COMMITTED',
    message: getResolutionSuccessMessage(params.resolutionType, params.details),
  };
}

function getResolutionSuccessMessage(
  type: string,
  details: Record<string, unknown>
): string {
  switch (type) {
    case 'matched_sale':
      return details.sale_id
        ? `Linked to confirmed sales record #${details.sale_id}.`
        : 'Classified as business product sale.';
    case 'service':
      return `Classified as service revenue (${details.service_label || details.service_type || 'Service'}).`;
    case 'expense':
      return `Recorded business expenditure for ${details.category || 'Operating Expense'} (Ksh ${details.amount || ''}).`;
    case 'internal_transfer':
      return `Recorded internal transfer: ${details.source_account} → ${details.destination_account}. Excluded from profit/loss totals.`;
    case 'personal_excluded':
      return 'Excluded from business revenue and expense balance.';
    default:
      return 'Classification saved successfully.';
  }
}

/**
 * Reclassifies / corrects an already confirmed financial event with full audit logging.
 */
export async function correctSharedFinancialEvent(params: {
  eventId: string;
  newResolutionType: 'matched_sale' | 'service' | 'expense' | 'internal_transfer' | 'personal_excluded';
  reason: string;
  details: Record<string, unknown>;
  actorId?: string;
}): Promise<ClassificationActionResult> {
  const actorId = params.actorId || 'desktop_manager';

  // 1. Try public.correct_financial_event_classification RPC
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/correct_financial_event_classification`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_event_id: params.eventId,
        p_resolver_id: actorId,
        p_resolution_type: params.newResolutionType,
        p_details: params.details,
        p_reason: params.reason.trim(),
        p_save_as_rule: false,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        return {
          status: 'COMMITTED',
          message: `Classification corrected to ${params.newResolutionType}. Journal reversal and audit logged.`,
        };
      }
      return {
        status: 'REJECTED',
        message: String(data.message || 'Correction was rejected.'),
      };
    }
  } catch {
    // Proceed to fallback
  }

  // 2. Direct fallback reclassification
  return resolveSharedFinancialEvent({
    eventId: params.eventId,
    resolutionType: params.newResolutionType,
    details: {
      ...params.details,
      correction_reason: params.reason,
      corrected_by: actorId,
    },
    resolverId: actorId,
  });
}

export interface RealtimeSubscriptionHandle {
  close: () => void;
}

/**
 * Connects directly to Supabase Realtime WebSocket for live `postgres_changes`
 * on `public.financial_events` (with fallback to `android_financial_events`),
 * including heartbeat and bounded reconnect backoff.
 */
export function subscribeToFinancialEvents(options: {
  onChange: () => void;
  onConnectionChange?: (connected: boolean) => void;
}): RealtimeSubscriptionHandle {
  if (typeof WebSocket === 'undefined') {
    return { close: () => undefined };
  }

  let closed = false;
  let socket: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let refCounter = 1;
  let reconnectAttempts = 0;

  const clearTimers = () => {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    clearTimers();

    const wsUrl = supabaseConfig.getRealtimeWebSocketUrl();

    try {
      socket = new WebSocket(wsUrl);
    } catch {
      options.onConnectionChange?.(false);
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      if (closed || !socket) return;
      reconnectAttempts = 0;
      const joinRef = String(refCounter++);
      
      // Join channel for canonical financial_events
      socket.send(
        JSON.stringify({
          topic: 'realtime:public:financial_events',
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { ack: false, self: false },
              presence: { key: '' },
              postgres_changes: [
                {
                  event: '*',
                  schema: 'public',
                  table: 'financial_events',
                },
                {
                  event: '*',
                  schema: 'public',
                  table: 'android_financial_events',
                },
              ],
            },
            access_token: supabaseConfig.getApiKey(),
          },
          ref: joinRef,
        })
      );

      heartbeatTimer = window.setInterval(() => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              topic: 'phoenix',
              event: 'heartbeat',
              payload: {},
              ref: String(refCounter++),
            })
          );
        }
      }, 25_000);
    };

    socket.onmessage = (event) => {
      if (closed) return;
      try {
        const msg = JSON.parse(String(event.data || '{}'));
        if (msg.event === 'phx_reply' && msg.payload?.status === 'ok') {
          options.onConnectionChange?.(true);
          return;
        }
        if (msg.event === 'postgres_changes' || msg.event === 'INSERT' || msg.event === 'UPDATE') {
          options.onChange();
        }
      } catch {
        // Ignore malformed websocket frames
      }
    };

    socket.onerror = () => {
      options.onConnectionChange?.(false);
    };

    socket.onclose = () => {
      options.onConnectionChange?.(false);
      clearTimers();
      if (!closed) {
        scheduleReconnect();
      }
    };
  };

  const scheduleReconnect = () => {
    if (closed) return;
    const delayMs = Math.min(30_000, 1500 * Math.pow(2, Math.min(reconnectAttempts, 4)));
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      connect();
    }, delayMs);
  };

  connect();

  return {
    close: () => {
      closed = true;
      clearTimers();
      if (socket && socket.readyState <= WebSocket.OPEN) {
        try {
          socket.close();
        } catch {
          // Ignore close errors
        }
      }
      socket = null;
    },
  };
}
