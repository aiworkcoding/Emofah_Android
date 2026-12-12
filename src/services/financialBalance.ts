export type ClassificationStatus =
  | 'PENDING_CLASSIFICATION'
  | 'BUSINESS_PRODUCT'
  | 'BUSINESS_SERVICE'
  | 'BUSINESS_EXPENSE'
  | 'INTERNAL_TRANSFER'
  | 'NON_BUSINESS';

export type TransactionDirection = 'INFLOW' | 'OUTFLOW' | 'TRANSFER';

export interface SharedFinancialTransaction {
  id: string;
  clientEventId: string | null;
  eventType: string;
  direction: TransactionDirection;
  amount: number;
  currency: string;
  classificationStatus: ClassificationStatus;
  referenceCode: string | null;
  channel: string | null;
  counterparty: string | null;
  counterpartyAccount: string | null;
  transactionCost: number | null;
  newBalance: number | null;
  occurredText: string | null;
  rawEvidence: string | null;
  parseStatus: string | null;
  source: string;
  actorId: string | null;
  deviceId: string | null;
  notes: string | null;
  occurredAt: string;
  createdAt: string;
  updatedAt: string | null;
  linkedSaleId: number | null;
  linkedClientSaleId: string | null;
  linkedServiceId: string | null;
  linkedClientServiceId: string | null;
  linkedProductId: number | null;
  linkedProductName: string | null;
  linkedQuantity: number | null;
  linkedExpenseId?: string | null;
  linkedTransferId?: string | null;
  classificationNote: string | null;
  classifiedAt: string | null;
  classifiedBy: string | null;
  classifiedDevice: string | null;
  excludesFromBalance: boolean;
  serviceUnitPrice: number | null;
  serviceDiscountAmount: number | null;
  serviceTotalRevenue: number | null;
  serviceType: string | null;
  serviceLabel: string | null;
  saleTotalPrice: number | null;
  saleQtySold: number | null;
  sourceAccount?: string | null;
  destinationAccount?: string | null;
  expenseCategory?: string | null;
  expensePayee?: string | null;
}

export interface RecentSaleOption {
  saleId: number;
  productId: number;
  productName: string;
  qtySold: number;
  totalPrice: number;
  saleDate: string;
  alreadyLinkedEventId: string | null;
}

export interface ClassificationHistoryEntry {
  id: string;
  eventId: string;
  previousStatus: string | null;
  newStatus: string;
  action: string;
  linkedProductId: number | null;
  linkedSaleId: number | null;
  linkedServiceId: string | null;
  note: string | null;
  actorId: string | null;
  deviceId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface BusinessBalanceSummary {
  businessBalance: number;
  businessProductNet: number;
  businessProductCount: number;
  businessServiceNet: number;
  businessServiceCount: number;
  businessExpenseNet: number;
  businessExpenseCount: number;
  internalTransferCount: number;
  internalTransferVolume: number;
  pendingCount: number;
  pendingExcludedAmount: number;
  nonBusinessCount: number;
  nonBusinessExcludedAmount: number;
  totalTransactions?: number;
}

export interface ServiceOperationOption {
  code: string;
  label: string;
  unitLabel: string;
  defaultUnitPrice: number;
}

export const SERVICE_OPERATION_OPTIONS: ServiceOperationOption[] = [
  { code: 'PRINTING', label: 'Printing', unitLabel: 'pages', defaultUnitPrice: 10 },
  { code: 'PHOTOCOPYING', label: 'Photocopying', unitLabel: 'pages', defaultUnitPrice: 5 },
  { code: 'SCANNING', label: 'Scanning', unitLabel: 'pages', defaultUnitPrice: 20 },
  { code: 'INTERNET_BROWSING', label: 'Internet / Cyber', unitLabel: 'sessions', defaultUnitPrice: 60 },
  { code: 'EGOV_ASSISTANCE', label: 'eCitizen / Gov Assist', unitLabel: 'requests', defaultUnitPrice: 150 },
  { code: 'LAMINATION_BINDING', label: 'Lamination / Binding', unitLabel: 'items', defaultUnitPrice: 50 },
  { code: 'DOCUMENT_TYPING', label: 'Document Typing', unitLabel: 'pages', defaultUnitPrice: 50 },
  { code: 'OTHER_SERVICE', label: 'Other Service', unitLabel: 'units', defaultUnitPrice: 100 },
];

export interface OperationalAccount {
  code: string;
  name: string;
  category: 'MOBILE_MONEY' | 'BANK' | 'CASH';
  description: string;
}

export const OPERATIONAL_ACCOUNTS: OperationalAccount[] = [
  {
    code: 'POCHI_LA_BIASHARA',
    name: 'Pochi la Biashara (Merchant Till)',
    category: 'MOBILE_MONEY',
    description: 'Safaricom Pochi direct merchant receiving till',
  },
  {
    code: 'MPESA_FLOAT',
    name: 'M-Pesa Operating Float',
    category: 'MOBILE_MONEY',
    description: 'Working till mobile liquidity float',
  },
  {
    code: 'COOP_BANK',
    name: 'Co-operative Bank Main Operations',
    category: 'BANK',
    description: 'Co-op Bank formal business operational account (01109...)',
  },
  {
    code: 'CASH_REGISTER',
    name: 'Store Cash Register',
    category: 'CASH',
    description: 'Physical retail cash drawer',
  },
  {
    code: 'PETTY_CASH',
    name: 'Petty Cash Drawer',
    category: 'CASH',
    description: 'Store petty cash for daily incidentals',
  },
];

export const EXPENSE_CATEGORIES = [
  'Stock & Inventory Purchase',
  'Store Rent & Premises',
  'Electricity / Kenya Power',
  'Internet / Fiber Service',
  'Packaging & Store Supplies',
  'Local Transport / Boda Boda',
  'Equipment Maintenance & Repair',
  'Staff Lunch / Refreshments',
  'County License / Cess',
  'Other Business Expense',
] as const;

export function normalizeClassificationStatus(
  rawStatus: string | null | undefined,
  excludesFromBalance?: boolean
): ClassificationStatus {
  if (excludesFromBalance) {
    return 'NON_BUSINESS';
  }
  const normalized = (rawStatus || '').trim().toUpperCase();
  switch (normalized) {
    case 'BUSINESS_PRODUCT':
    case 'MATCHED_SALE':
      return 'BUSINESS_PRODUCT';
    case 'BUSINESS_SERVICE':
    case 'SERVICE':
    case 'SERVICE_REVENUE':
      return 'BUSINESS_SERVICE';
    case 'BUSINESS_EXPENSE':
    case 'EXPENSE':
      return 'BUSINESS_EXPENSE';
    case 'INTERNAL_TRANSFER':
    case 'TRANSFER':
      return 'INTERNAL_TRANSFER';
    case 'NON_BUSINESS':
    case 'PERSONAL_EXCLUDED':
    case 'REMOVED':
    case 'PERSONAL':
      return 'NON_BUSINESS';
    case 'PENDING_CLASSIFICATION':
    case 'PENDING_DESKTOP_RULES':
    case 'PENDING':
    case 'UNCLASSIFIED':
    case '':
    default:
      return 'PENDING_CLASSIFICATION';
  }
}

export function normalizeDirection(raw: string | null | undefined): TransactionDirection {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'OUTFLOW') return 'OUTFLOW';
  if (upper === 'TRANSFER') return 'TRANSFER';
  return 'INFLOW';
}

const NON_REVENUE_CHANNELS = new Set([
  'DEPOSIT',
  'CASH_DEPOSIT',
  'REVERSAL',
  'WITHDRAW_AGENT',
  'AGENT_WITHDRAWAL',
  'PAYBILL',
  'BUY_GOODS_TILL',
  'SEND_MONEY',
  'AIRTIME_BUNDLE',
  'FULIZA_REPAYMENT',
]);

export function canClassifyTransaction(
  tx: Pick<SharedFinancialTransaction, 'classificationStatus' | 'excludesFromBalance'>
): boolean {
  return normalizeClassificationStatus(tx.classificationStatus, tx.excludesFromBalance) === 'PENDING_CLASSIFICATION';
}

export function canClassifyAsRevenue(
  tx: Pick<SharedFinancialTransaction, 'classificationStatus' | 'excludesFromBalance' | 'direction' | 'channel'>
): boolean {
  if (!canClassifyTransaction(tx)) return false;
  if (normalizeDirection(tx.direction) !== 'INFLOW') return false;
  const normalizedChannel = (tx.channel || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (normalizedChannel && NON_REVENUE_CHANNELS.has(normalizedChannel)) {
    return false;
  }
  return true;
}

export function computeTransactionBusinessContribution(tx: SharedFinancialTransaction): number {
  const status = normalizeClassificationStatus(tx.classificationStatus, tx.excludesFromBalance);
  
  // Non-business and pending do not contribute to business balance
  if (status === 'NON_BUSINESS' || status === 'PENDING_CLASSIFICATION') {
    return 0;
  }

  // Internal transfers NEVER affect business income or expenditure totals
  if (status === 'INTERNAL_TRANSFER' || tx.direction === 'TRANSFER') {
    return 0;
  }

  const fee = Number(tx.transactionCost) > 0 ? Number(tx.transactionCost) : 0;
  const amount = Number(tx.amount) || 0;

  // Any OUTFLOW or BUSINESS_EXPENSE is a negative business contribution
  if (tx.direction === 'OUTFLOW' || status === 'BUSINESS_EXPENSE') {
    return -(amount + fee);
  }

  // Service Revenue
  if (status === 'BUSINESS_SERVICE') {
    const netService =
      tx.serviceTotalRevenue !== null && Number.isFinite(tx.serviceTotalRevenue)
        ? Number(tx.serviceTotalRevenue)
        : amount;
    return netService - fee;
  }

  // Product Sale
  const netProduct =
    tx.saleTotalPrice !== null && Number.isFinite(tx.saleTotalPrice)
      ? Number(tx.saleTotalPrice)
      : amount;
  return netProduct - fee;
}

export function computeBusinessBalanceSummary(
  transactions: SharedFinancialTransaction[]
): BusinessBalanceSummary {
  const seenKeys = new Set<string>();
  let businessProductNet = 0;
  let businessProductCount = 0;
  let businessServiceNet = 0;
  let businessServiceCount = 0;
  let businessExpenseNet = 0;
  let businessExpenseCount = 0;
  let internalTransferCount = 0;
  let internalTransferVolume = 0;
  let pendingCount = 0;
  let pendingExcludedAmount = 0;
  let nonBusinessCount = 0;
  let nonBusinessExcludedAmount = 0;

  for (const tx of transactions) {
    const dedupKey = tx.id || tx.clientEventId || tx.referenceCode || `${tx.occurredAt}-${tx.amount}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const status = normalizeClassificationStatus(tx.classificationStatus, tx.excludesFromBalance);
    const amount = Number(tx.amount) || 0;

    if (status === 'PENDING_CLASSIFICATION') {
      pendingCount += 1;
      pendingExcludedAmount += amount;
      continue;
    }

    if (status === 'NON_BUSINESS') {
      nonBusinessCount += 1;
      nonBusinessExcludedAmount += amount;
      continue;
    }

    if (status === 'INTERNAL_TRANSFER' || tx.direction === 'TRANSFER') {
      internalTransferCount += 1;
      internalTransferVolume += amount;
      continue; // Internal transfers do not affect business net income or expense totals
    }

    if (status === 'BUSINESS_EXPENSE') {
      businessExpenseCount += 1;
      businessExpenseNet += Math.abs(computeTransactionBusinessContribution(tx));
      continue;
    }

    const contribution = computeTransactionBusinessContribution(tx);
    if (status === 'BUSINESS_PRODUCT') {
      businessProductCount += 1;
      businessProductNet += contribution;
    } else if (status === 'BUSINESS_SERVICE') {
      businessServiceCount += 1;
      businessServiceNet += contribution;
    }
  }

  const netBalance = Math.round((businessProductNet + businessServiceNet - businessExpenseNet) * 100) / 100;

  return {
    businessBalance: netBalance,
    businessProductNet: Math.round(businessProductNet * 100) / 100,
    businessProductCount,
    businessServiceNet: Math.round(businessServiceNet * 100) / 100,
    businessServiceCount,
    businessExpenseNet: Math.round(businessExpenseNet * 100) / 100,
    businessExpenseCount,
    internalTransferCount,
    internalTransferVolume: Math.round(internalTransferVolume * 100) / 100,
    pendingCount,
    pendingExcludedAmount: Math.round(pendingExcludedAmount * 100) / 100,
    nonBusinessCount,
    nonBusinessExcludedAmount: Math.round(nonBusinessExcludedAmount * 100) / 100,
    totalTransactions: seenKeys.size,
  };
}

export function isSaleAvailableForLinking(
  sale: RecentSaleOption,
  currentEventId?: string | null
): boolean {
  if (!sale.alreadyLinkedEventId) return true;
  if (currentEventId && sale.alreadyLinkedEventId === currentEventId) return true;
  return false;
}

export function formatKes(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-KE', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-Ksh ${formatted}` : `Ksh ${formatted}`;
}
