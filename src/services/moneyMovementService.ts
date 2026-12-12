import { OPERATIONAL_ACCOUNTS, type OperationalAccount } from './financialBalance.ts';
import { supabaseConfig } from './supabaseConfig.ts';

const SUPABASE_URL = supabaseConfig.getUrl();

function supabaseHeaders(): Record<string, string> {
  return supabaseConfig.getHeaders();
}

export interface MoneyMovement {
  id: string;
  movementReference: string;
  movementType: 'INTERNAL_TRANSFER' | 'BANK_TRANSFER' | 'FLOAT_SWEEP' | 'CASH_BANKING' | 'PETTY_CASH';
  amount: number;
  currency: string;
  accountFromCode: string;
  accountToCode: string;
  description: string;
  externalReference: string | null;
  evidenceReference: string | null;
  evidenceName: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdBy: string;
  createdByEmail: string | null;
  approvedBy: string | null;
  approvedByEmail: string | null;
  decisionReason: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  financialEventId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MoneyMovementRecord = MoneyMovement;

export function mapMoneyMovementRow(raw: Record<string, unknown>): MoneyMovement {
  return {
    id: String(raw.id || ''),
    movementReference: String(raw.movement_reference || ''),
    movementType: (raw.movement_type as MoneyMovement['movementType']) || 'INTERNAL_TRANSFER',
    amount: Number(raw.amount) || 0,
    currency: String(raw.currency || 'KES'),
    accountFromCode: String(raw.account_from_code || ''),
    accountToCode: String(raw.account_to_code || ''),
    description: String(raw.description || ''),
    externalReference: raw.external_reference ? String(raw.external_reference) : null,
    evidenceReference: raw.evidence_reference ? String(raw.evidence_reference) : null,
    evidenceName: raw.evidence_name ? String(raw.evidence_name) : null,
    status: (raw.status as MoneyMovement['status']) || 'pending',
    createdBy: String(raw.created_by || ''),
    createdByEmail: raw.created_by_email ? String(raw.created_by_email) : null,
    approvedBy: raw.approved_by ? String(raw.approved_by) : null,
    approvedByEmail: raw.approved_by_email ? String(raw.approved_by_email) : null,
    decisionReason: raw.decision_reason ? String(raw.decision_reason) : null,
    approvedAt: raw.approved_at ? String(raw.approved_at) : null,
    rejectedAt: raw.rejected_at ? String(raw.rejected_at) : null,
    financialEventId: raw.financial_event_id ? String(raw.financial_event_id) : null,
    createdAt: String(raw.created_at || new Date().toISOString()),
    updatedAt: String(raw.updated_at || raw.created_at || new Date().toISOString()),
  };
}

/**
 * Record an account-to-account money movement or banking liquidity sweep.
 * Examples:
 * - Pochi la Biashara -> M-Pesa Float
 * - M-Pesa Float -> Co-op Bank
 * - Cash Register -> Co-op Bank
 */
export async function recordMoneyMovement(params: {
  movementType?: MoneyMovement['movementType'];
  amount: number;
  accountFromCode: string;
  accountToCode: string;
  description: string;
  externalReference?: string | null;
  evidenceReference?: string | null;
  evidenceName?: string | null;
  financialEventId?: string | null;
  createdBy?: string;
}): Promise<MoneyMovement> {
  if (params.accountFromCode === params.accountToCode) {
    throw new Error('A money movement requires two distinct accounts (source and destination cannot be identical).');
  }

  if (params.amount <= 0) {
    throw new Error('Transfer amount must be greater than zero.');
  }

  const createdBy = params.createdBy || 'desktop_treasurer';
  const movementType = params.movementType || 'INTERNAL_TRANSFER';
  const refCode =
    params.externalReference?.trim() ||
    `MM-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  // 1. Try public.banking_record_money_movement RPC
  try {
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/banking_record_money_movement`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_movement_type: movementType,
        p_amount: params.amount,
        p_account_from_code: params.accountFromCode,
        p_account_to_code: params.accountToCode,
        p_description: params.description,
        p_external_reference: refCode,
        p_evidence_reference: params.evidenceReference ?? null,
        p_evidence_name: params.evidenceName ?? null,
      }),
    });

    if (rpcRes.ok) {
      const data = await rpcRes.json();
      return mapMoneyMovementRow(data);
    }
  } catch {
    // Proceed to REST insert
  }

  // 2. Direct REST insert to public.money_movements
  const payload = {
    movement_reference: refCode,
    movement_type: movementType,
    amount: params.amount,
    currency: 'KES',
    account_from_code: params.accountFromCode,
    account_to_code: params.accountToCode,
    description: params.description,
    external_reference: refCode,
    evidence_reference: params.evidenceReference ?? null,
    evidence_name: params.evidenceName ?? null,
    status: 'approved', // Direct desktop transfer confirmed
    created_by: createdBy,
    financial_event_id: params.financialEventId ?? null,
    approved_by: createdBy,
    approved_at: new Date().toISOString(),
  };

  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/money_movements`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(),
      Prefer: 'return=representation',
    },
    body: JSON.stringify(payload),
  });

  if (!insertRes.ok) {
    const errText = await insertRes.text();
    throw new Error(`Failed to record money movement: ${errText || `HTTP ${insertRes.status}`}`);
  }

  const [row]: Record<string, unknown>[] = await insertRes.json();
  return mapMoneyMovementRow(row);
}

export async function recordInternalTransfer(params: {
  fromAccount: string;
  toAccount: string;
  amount: number;
  referenceNumber?: string;
  reason?: string;
  initiatedBy?: string;
}): Promise<MoneyMovement> {
  return recordMoneyMovement({
    movementType: 'INTERNAL_TRANSFER',
    amount: params.amount,
    accountFromCode: params.fromAccount,
    accountToCode: params.toAccount,
    description: params.reason || `Internal transfer ${params.fromAccount} -> ${params.toAccount}`,
    externalReference: params.referenceNumber || null,
    createdBy: params.initiatedBy || 'desktop_treasurer',
  });
}

/**
 * Approve or reject a pending banking money movement.
 */
export async function decideMoneyMovement(params: {
  movementId: string;
  approve: boolean;
  decisionReason?: string;
  actorId?: string;
}): Promise<void> {
  const actorId = params.actorId || 'desktop_manager';

  // 1. Try public.banking_decide_money_movement RPC
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/banking_decide_money_movement`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_movement_id: params.movementId,
        p_approve: params.approve,
        p_decision_reason: params.decisionReason ?? null,
      }),
    });
    if (res.ok) return;
  } catch {
    // Fall back to REST update
  }

  // 2. Direct REST update
  const updatePayload = {
    status: params.approve ? 'approved' : 'rejected',
    approved_by: params.approve ? actorId : null,
    approved_at: params.approve ? new Date().toISOString() : null,
    rejected_at: params.approve ? null : new Date().toISOString(),
    decision_reason: params.decisionReason || null,
    updated_at: new Date().toISOString(),
  };

  const res = await fetch(`${SUPABASE_URL}/rest/v1/money_movements?id=eq.${params.movementId}`, {
    method: 'PATCH',
    headers: supabaseHeaders(),
    body: JSON.stringify(updatePayload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to decide money movement: ${errText || `HTTP ${res.status}`}`);
  }
}

/**
 * Fetch money movements from canonical public.money_movements table.
 */
export async function fetchMoneyMovements(params?: {
  limit?: number;
  status?: string;
}): Promise<MoneyMovement[]> {
  const limit = params?.limit || 50;
  let url = `${SUPABASE_URL}/rest/v1/money_movements?select=*&order=created_at.desc&limit=${limit}`;
  if (params?.status) {
    url += `&status=eq.${params.status}`;
  }

  const res = await fetch(url, { headers: supabaseHeaders() });
  if (!res.ok) {
    return [];
  }

  const rows: Record<string, unknown>[] = await res.json();
  return rows.map(mapMoneyMovementRow);
}

export function getAccountLabel(code: string | null | undefined): string {
  if (!code) return 'Unknown Account';
  const found = OPERATIONAL_ACCOUNTS.find((a: OperationalAccount) => a.code === code);
  return found ? found.name : code;
}
