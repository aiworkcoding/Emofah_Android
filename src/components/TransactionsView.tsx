import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Ban,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Package,
  Receipt,
  RefreshCw,
  Search,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  canClassifyAsRevenue,
  canClassifyTransaction,
  computeTransactionBusinessContribution,
  EXPENSE_CATEGORIES,
  formatKes,
  isSaleAvailableForLinking,
  OPERATIONAL_ACCOUNTS,
  SERVICE_OPERATION_OPTIONS,
  type BusinessBalanceSummary,
  type ClassificationHistoryEntry,
  type ClassificationStatus,
  type RecentSaleOption,
  type SharedFinancialTransaction,
} from '../services/financialBalance';
import type { ClassificationActionResult } from '../services/financialTransactions';
import { getAccountLabel } from '../services/moneyMovementService';
import type { ProductIdentity } from '../services/productCatalog';

export type ClassificationModalMode =
  | 'product'
  | 'service'
  | 'expense'
  | 'transfer'
  | 'correction'
  | 'non_business';

interface TransactionsViewProps {
  transactions: SharedFinancialTransaction[];
  recentSales: RecentSaleOption[];
  history: ClassificationHistoryEntry[];
  products: ProductIdentity[];
  summary: BusinessBalanceSummary;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  warning: string | null;
  isRealtimeConnected: boolean;
  lastUpdatedAt: string | null;
  busyEventId: string | null;
  actionFeedback: { tone: 'success' | 'warning' | 'error'; message: string } | null;
  externalActionRequest: { tx: SharedFinancialTransaction; mode: ClassificationModalMode } | null;
  onClearExternalActionRequest: () => void;
  onClearFeedback: () => void;
  onRefresh: () => void;
  onClassifyProduct: (params: {
    eventId: string;
    productId?: number | null;
    quantity?: number;
    existingSaleId?: number | null;
    unitSellPrice?: number | null;
    paymentMethod?: 'CASH' | 'MPESA' | 'BANK';
    note?: string | null;
  }) => Promise<ClassificationActionResult>;
  onClassifyService: (params: {
    eventId: string;
    serviceType: string;
    serviceLabel?: string | null;
    quantityOrDuration: number;
    unitLabel?: string;
    unitPrice?: number | null;
    discountAmount?: number;
    note?: string | null;
  }) => Promise<ClassificationActionResult>;
  onClassifyExpense?: (params: {
    eventId: string;
    category: string;
    subcategory?: string | null;
    payeeName?: string | null;
    description?: string | null;
    amount?: number;
  }) => Promise<ClassificationActionResult>;
  onClassifyInternalTransfer?: (params: {
    eventId: string;
    sourceAccount: string;
    destinationAccount: string;
    notes?: string | null;
  }) => Promise<ClassificationActionResult>;
  onClassifyNonBusiness: (params: {
    eventId: string;
    reason?: string | null;
  }) => Promise<ClassificationActionResult>;
  onCorrectClassification?: (params: {
    eventId: string;
    newResolutionType: 'matched_sale' | 'service' | 'expense' | 'internal_transfer' | 'personal_excluded';
    reason: string;
    details: Record<string, unknown>;
  }) => Promise<ClassificationActionResult>;
}

type FilterView =
  | 'ALL'
  | 'PENDING_CLASSIFICATION'
  | 'BUSINESS_PRODUCT'
  | 'BUSINESS_SERVICE'
  | 'BUSINESS_EXPENSE'
  | 'INTERNAL_TRANSFER'
  | 'NON_BUSINESS'
  | 'HISTORY';

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusDisplayLabel(status: ClassificationStatus): string {
  switch (status) {
    case 'PENDING_CLASSIFICATION':
      return 'Awaiting Classification';
    case 'BUSINESS_PRODUCT':
      return 'Product Sale';
    case 'BUSINESS_SERVICE':
      return 'Service Revenue';
    case 'BUSINESS_EXPENSE':
      return 'Business Expense';
    case 'INTERNAL_TRANSFER':
      return 'Internal Transfer';
    case 'NON_BUSINESS':
      return 'Excluded (Personal)';
  }
}

export function TransactionsView({
  transactions,
  recentSales,
  history,
  products,
  summary,
  isLoading,
  isRefreshing,
  error,
  warning,
  isRealtimeConnected,
  lastUpdatedAt,
  busyEventId,
  actionFeedback,
  externalActionRequest,
  onClearExternalActionRequest,
  onClearFeedback,
  onRefresh,
  onClassifyProduct,
  onClassifyService,
  onClassifyExpense,
  onClassifyInternalTransfer,
  onClassifyNonBusiness,
  onCorrectClassification,
}: TransactionsViewProps) {
  const [filterView, setFilterView] = useState<FilterView>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalTarget, setModalTarget] = useState<{
    tx: SharedFinancialTransaction;
    mode: ClassificationModalMode;
  } | null>(null);

  // Product modal form state
  const [productLinkMode, setProductLinkMode] = useState<'new_sale' | 'existing_sale'>('new_sale');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productQty, setProductQty] = useState<string>('1');
  const [productUnitPrice, setProductUnitPrice] = useState<string>('');
  const [selectedExistingSaleId, setSelectedExistingSaleId] = useState<string>('');
  const [productSearch, setProductSearch] = useState('');
  const [productNote, setProductNote] = useState('');

  // Service modal form state
  const [serviceType, setServiceType] = useState<string>(SERVICE_OPERATION_OPTIONS[0].code);
  const [serviceQty, setServiceQty] = useState<string>('1');
  const [serviceUnitPrice, setServiceUnitPrice] = useState<string>('');
  const [serviceDiscount, setServiceDiscount] = useState<string>('0');
  const [serviceNote, setServiceNote] = useState<string>('');

  // Expense modal form state
  const [expenseCategory, setExpenseCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expensePayee, setExpensePayee] = useState<string>('');
  const [expenseDescription, setExpenseDescription] = useState<string>('');

  // Transfer modal form state
  const [transferSource, setTransferSource] = useState<string>(OPERATIONAL_ACCOUNTS[0].code);
  const [transferDest, setTransferDest] = useState<string>(OPERATIONAL_ACCOUNTS[1].code);
  const [transferNotes, setTransferNotes] = useState<string>('');

  // Correction modal form state
  const [correctionTargetType, setCorrectionTargetType] = useState<'matched_sale' | 'service' | 'expense' | 'internal_transfer' | 'personal_excluded'>('expense');
  const [correctionReason, setCorrectionReason] = useState<string>('');

  // Non-business modal form state
  const [nonBizReason, setNonBizReason] = useState<string>('Personal / non-business transfer');

  const openModal = (tx: SharedFinancialTransaction, mode: ClassificationModalMode) => {
    setModalTarget({ tx, mode });
    setProductLinkMode('new_sale');
    setProductQty('1');
    setProductUnitPrice(String(tx.amount));
    setSelectedExistingSaleId('');
    setProductSearch('');
    setProductNote('');
    setSelectedProductId(products[0] ? String(products[0].id) : '');

    setServiceType(SERVICE_OPERATION_OPTIONS[0].code);
    setServiceQty('1');
    setServiceUnitPrice(String(tx.amount));
    setServiceDiscount('0');
    setServiceNote(tx.counterparty ? `Payment from ${tx.counterparty}` : '');

    setExpenseCategory(EXPENSE_CATEGORIES[0]);
    setExpensePayee(tx.counterparty || 'Vendor');
    setExpenseDescription(tx.rawEvidence || `Business expense payment ${tx.referenceCode || ''}`);

    if (tx.direction === 'OUTFLOW') {
      setTransferSource('MPESA_FLOAT');
      setTransferDest('COOP_BANK');
    } else {
      setTransferSource('POCHI_LA_BIASHARA');
      setTransferDest('MPESA_FLOAT');
    }
    setTransferNotes(`Liquidity transfer for ${tx.referenceCode || 'account top-up'}`);

    setCorrectionTargetType(tx.direction === 'OUTFLOW' ? 'expense' : 'matched_sale');
    setCorrectionReason('');
    setNonBizReason('Personal / non-business transaction');
  };

  useEffect(() => {
    if (externalActionRequest) {
      openModal(externalActionRequest.tx, externalActionRequest.mode);
      onClearExternalActionRequest();
    }
  }, [externalActionRequest, onClearExternalActionRequest]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 60);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          String(p.id) === q
      )
      .slice(0, 60);
  }, [products, productSearch]);

  const unlinkedSales = useMemo(
    () =>
      recentSales.filter((sale) =>
        isSaleAvailableForLinking(sale, modalTarget?.tx.id)
      ),
    [recentSales, modalTarget]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filterView !== 'ALL' && filterView !== 'HISTORY') {
        if (tx.classificationStatus !== filterView) return false;
      }
      if (!q) return true;
      return (
        (tx.referenceCode || '').toLowerCase().includes(q) ||
        (tx.counterparty || '').toLowerCase().includes(q) ||
        (tx.counterpartyAccount || '').toLowerCase().includes(q) ||
        (tx.linkedProductName || '').toLowerCase().includes(q) ||
        (tx.serviceLabel || '').toLowerCase().includes(q) ||
        (tx.rawEvidence || '').toLowerCase().includes(q) ||
        (tx.expenseCategory || '').toLowerCase().includes(q) ||
        (tx.sourceAccount || '').toLowerCase().includes(q) ||
        (tx.destinationAccount || '').toLowerCase().includes(q) ||
        String(tx.amount).includes(q)
      );
    });
  }, [transactions, filterView, searchQuery]);

  const selectedProductObj = useMemo(
    () => products.find((p) => String(p.id) === selectedProductId) || null,
    [products, selectedProductId]
  );

  const selectedServiceOption = useMemo(
    () =>
      SERVICE_OPERATION_OPTIONS.find((s) => s.code === serviceType) ||
      SERVICE_OPERATION_OPTIONS[0],
    [serviceType]
  );

  const handleSubmitProduct = async () => {
    if (!modalTarget) return;
    const tx = modalTarget.tx;
    if (productLinkMode === 'existing_sale') {
      const saleId = Number(selectedExistingSaleId);
      if (!saleId) return;
      const saleObj = recentSales.find((s) => s.saleId === saleId);
      const res = await onClassifyProduct({
        eventId: tx.id,
        existingSaleId: saleId,
        productId: saleObj?.productId ?? null,
        quantity: saleObj?.qtySold ?? 1,
        note: productNote,
      });
      if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
        setModalTarget(null);
      }
    } else {
      const pid = Number(selectedProductId);
      const qty = Math.max(1, Number(productQty) || 1);
      const unitPrice = Number(productUnitPrice);
      if (!pid) return;
      const res = await onClassifyProduct({
        eventId: tx.id,
        productId: pid,
        quantity: qty,
        unitSellPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : null,
        paymentMethod: tx.source.includes('MPESA') ? 'MPESA' : 'CASH',
        note: productNote,
      });
      if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
        setModalTarget(null);
      }
    }
  };

  const handleSubmitService = async () => {
    if (!modalTarget) return;
    const qty = Math.max(1, Number(serviceQty) || 1);
    const unitPrice = Number(serviceUnitPrice);
    const discount = Math.max(0, Number(serviceDiscount) || 0);
    const res = await onClassifyService({
      eventId: modalTarget.tx.id,
      serviceType,
      serviceLabel: selectedServiceOption.label,
      quantityOrDuration: qty,
      unitLabel: selectedServiceOption.unitLabel,
      unitPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : null,
      discountAmount: discount,
      note: serviceNote,
    });
    if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
      setModalTarget(null);
    }
  };

  const handleSubmitExpense = async () => {
    if (!modalTarget || !onClassifyExpense) return;
    const res = await onClassifyExpense({
      eventId: modalTarget.tx.id,
      category: expenseCategory,
      payeeName: expensePayee || 'Vendor',
      description: expenseDescription,
      amount: modalTarget.tx.amount,
    });
    if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
      setModalTarget(null);
    }
  };

  const handleSubmitTransfer = async () => {
    if (!modalTarget || !onClassifyInternalTransfer) return;
    if (transferSource === transferDest) {
      alert('Source and destination accounts must be distinct.');
      return;
    }
    const res = await onClassifyInternalTransfer({
      eventId: modalTarget.tx.id,
      sourceAccount: transferSource,
      destinationAccount: transferDest,
      notes: transferNotes,
    });
    if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
      setModalTarget(null);
    }
  };

  const handleSubmitCorrection = async () => {
    if (!modalTarget || !onCorrectClassification) return;
    if (!correctionReason.trim()) {
      alert('A documented reason is mandatory for correcting a classified financial transaction.');
      return;
    }
    const res = await onCorrectClassification({
      eventId: modalTarget.tx.id,
      newResolutionType: correctionTargetType,
      reason: correctionReason.trim(),
      details: {
        category: expenseCategory,
        source_account: transferSource,
        destination_account: transferDest,
      },
    });
    if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
      setModalTarget(null);
    }
  };

  const handleSubmitNonBusiness = async () => {
    if (!modalTarget) return;
    const res = await onClassifyNonBusiness({
      eventId: modalTarget.tx.id,
      reason: nonBizReason,
    });
    if (res.status === 'COMMITTED' || res.status === 'ALREADY_CLASSIFIED' || res.status === 'DUPLICATE_IGNORED') {
      setModalTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Refresh Controls */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#103c60] dark:text-[#f1f5f9]">
            Shared Financial Transactions
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
            <span className="font-semibold text-[#14558a] dark:text-[#43b1d4]">
              Canonical public.financial_events
            </span>
            <span aria-hidden="true">·</span>
            <span>{isRealtimeConnected ? 'Live Supabase Realtime active' : 'Polling auto-refresh'}</span>
            {lastUpdatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-data tabular-nums">Synced at {lastUpdatedAt}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-white/80 dark:bg-[#0d1f36] border border-[#103c60]/12 dark:border-[#43b1d4]/20 text-xs font-semibold text-[#103c60] dark:text-[#f1f5f9] hover:bg-white dark:hover:bg-[#132945] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Reconciling...' : 'Reconcile Ledger'}</span>
        </button>
      </header>

      {/* Authoritative Financial Balance Summary Strip (5 Canonical Classifications) */}
      <section
        aria-label="Authoritative Financial Breakdown"
        className="emofah-glass rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
      >
        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-[#0d1f36]/60 border border-[#103c60]/10 dark:border-[#43b1d4]/15">
          <div className="text-xs font-medium text-[#64748b] dark:text-[#94a3b8] flex items-center justify-between">
            <span>Net Business Balance</span>
            <Receipt className="w-3.5 h-3.5 text-[#14558a] dark:text-[#43b1d4]" />
          </div>
          <div className="font-mono-data tabular-nums text-xl font-bold text-[#103c60] dark:text-[#f1f5f9] mt-1">
            {formatKes(summary.businessBalance)}
          </div>
          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
            (Product + Service) − Expenses
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-[#0d1f36]/60 border border-emerald-500/15">
          <div className="text-xs font-medium text-emerald-800 dark:text-emerald-400 flex items-center justify-between">
            <span>Product Sales ({summary.businessProductCount})</span>
            <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="font-mono-data tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {formatKes(summary.businessProductNet)}
          </div>
          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
            Single-counted inventory
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-[#0d1f36]/60 border border-sky-500/15">
          <div className="text-xs font-medium text-sky-800 dark:text-sky-400 flex items-center justify-between">
            <span>Service Revenue ({summary.businessServiceCount})</span>
            <Briefcase className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="font-mono-data tabular-nums text-xl font-bold text-sky-700 dark:text-sky-400 mt-1">
            {formatKes(summary.businessServiceNet)}
          </div>
          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
            Net service revenue
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-[#0d1f36]/60 border border-rose-500/15">
          <div className="text-xs font-medium text-rose-800 dark:text-rose-400 flex items-center justify-between">
            <span>Business Expenses ({summary.businessExpenseCount})</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="font-mono-data tabular-nums text-xl font-bold text-rose-700 dark:text-rose-400 mt-1">
            {formatKes(summary.businessExpenseNet)}
          </div>
          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
            Deducted from business net
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-[#0d1f36]/60 border border-purple-500/15">
          <div className="text-xs font-medium text-purple-800 dark:text-purple-400 flex items-center justify-between">
            <span>Internal Transfers ({summary.internalTransferCount})</span>
            <ArrowRightLeft className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          </div>
          <div className="font-mono-data tabular-nums text-xl font-bold text-purple-700 dark:text-purple-400 mt-1">
            {formatKes(summary.internalTransferVolume)}
          </div>
          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
            Zero profit impact · Liquidity only
          </div>
        </div>
      </section>

      {/* Action feedback banner */}
      {actionFeedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            actionFeedback.tone === 'success'
              ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/60 text-emerald-900 dark:text-emerald-200'
              : actionFeedback.tone === 'warning'
              ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200'
              : 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span>{actionFeedback.message}</span>
          <button
            type="button"
            onClick={onClearFeedback}
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#081220] border border-[#103c60]/10 dark:border-[#43b1d4]/15">
          {(
            [
              { id: 'ALL', label: 'All Transactions' },
              { id: 'PENDING_CLASSIFICATION', label: `Pending (${summary.pendingCount})` },
              { id: 'BUSINESS_PRODUCT', label: 'Products' },
              { id: 'BUSINESS_SERVICE', label: 'Services' },
              { id: 'BUSINESS_EXPENSE', label: 'Expenses' },
              { id: 'INTERNAL_TRANSFER', label: 'Transfers' },
              { id: 'NON_BUSINESS', label: 'Personal' },
              { id: 'HISTORY', label: 'Audit History' },
            ] as const
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterView(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filterView === id
                  ? 'bg-white dark:bg-[#14558a] text-[#103c60] dark:text-[#f1f5f9] shadow-xs'
                  : 'text-[#64748b] dark:text-[#94a3b8] hover:text-[#103c60] dark:hover:text-[#f1f5f9]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[240px] max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748b]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reference, account, party..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/70 dark:bg-[#0d1f36]/70 border border-[#103c60]/12 dark:border-[#43b1d4]/20 text-xs text-[#103c60] dark:text-[#f1f5f9] placeholder-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
          />
        </div>
      </div>

      {/* Transactions List or History Table */}
      {filterView === 'HISTORY' ? (
        <section className="emofah-glass rounded-2xl overflow-hidden p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
            <History className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
            <span>Classification Audit Trail &amp; Reversal Journal</span>
          </h2>
          {history.length === 0 ? (
            <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">No classification corrections recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[#103c60]/10 dark:divide-[#43b1d4]/12 text-xs">
              {history.map((entry) => (
                <li key={entry.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                      {entry.action} · {entry.previousStatus || 'PENDING'} → {entry.newStatus}
                    </div>
                    <div className="text-[#64748b] dark:text-[#94a3b8] mt-0.5">
                      {entry.note} · Actor: {entry.actorId || 'operator'}
                    </div>
                  </div>
                  <div className="font-mono-data tabular-nums text-[#64748b]">
                    {formatTimestamp(entry.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : filteredTransactions.length === 0 ? (
        <div className="emofah-glass rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#103c60] dark:text-[#f1f5f9]">
            No transactions match the selected filter
          </p>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
            Events captured on Android or recorded on Desktop synchronize automatically to this canonical view.
          </p>
        </div>
      ) : (
        <section className="emofah-glass rounded-2xl overflow-hidden">
          <ul className="divide-y divide-[#103c60]/10 dark:divide-[#43b1d4]/12">
            {filteredTransactions.map((tx) => {
              const isInflow = tx.direction === 'INFLOW';
              const isPending = canClassifyTransaction(tx);
              const isBusy = busyEventId === tx.id;
              const contribution = computeTransactionBusinessContribution(tx);

              return (
                <li
                  key={tx.id}
                  className="px-5 py-4 hover:bg-white/60 dark:hover:bg-[#132945]/45 transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span
                          className={`font-mono-data tabular-nums text-base font-bold inline-flex items-center gap-1 ${
                            isInflow
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : tx.direction === 'OUTFLOW'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-purple-700 dark:text-purple-400'
                          }`}
                        >
                          {isInflow ? (
                            <ArrowDownLeft className="w-4 h-4 shrink-0" />
                          ) : tx.direction === 'OUTFLOW' ? (
                            <ArrowUpRight className="w-4 h-4 shrink-0" />
                          ) : (
                            <ArrowRightLeft className="w-4 h-4 shrink-0" />
                          )}
                          {formatKes(tx.amount)}
                        </span>

                        <span className="text-sm font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                          {isInflow
                            ? 'Received Money'
                            : tx.direction === 'OUTFLOW'
                            ? 'Sent Money'
                            : 'Account Transfer'}
                        </span>

                        <span
                          className={`text-xs font-semibold inline-flex items-center gap-1 ${
                            tx.classificationStatus === 'PENDING_CLASSIFICATION'
                              ? 'text-amber-700 dark:text-amber-300'
                              : tx.classificationStatus === 'BUSINESS_PRODUCT'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : tx.classificationStatus === 'BUSINESS_SERVICE'
                              ? 'text-sky-700 dark:text-sky-400'
                              : tx.classificationStatus === 'BUSINESS_EXPENSE'
                              ? 'text-rose-700 dark:text-rose-400'
                              : tx.classificationStatus === 'INTERNAL_TRANSFER'
                              ? 'text-purple-700 dark:text-purple-400'
                              : 'text-[#64748b] dark:text-[#94a3b8]'
                          }`}
                        >
                          {tx.classificationStatus === 'PENDING_CLASSIFICATION' ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : tx.classificationStatus === 'NON_BUSINESS' ? (
                            <Ban className="w-3.5 h-3.5" />
                          ) : tx.classificationStatus === 'INTERNAL_TRANSFER' ? (
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{statusDisplayLabel(tx.classificationStatus)}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#334155] dark:text-[#cbd5e1]">
                        <span>{tx.counterparty || 'Counterparty'}</span>
                        {tx.counterpartyAccount && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-data tabular-nums">{tx.counterpartyAccount}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-data tabular-nums">Ref {tx.referenceCode || tx.id.slice(0, 8)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-data tabular-nums">{formatTimestamp(tx.occurredAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {tx.source}
                        </span>
                      </div>

                      {/* Classification Detail Tag */}
                      {tx.classificationStatus !== 'PENDING_CLASSIFICATION' && (
                        <div className="text-xs text-[#64748b] dark:text-[#94a3b8] flex flex-wrap items-center gap-x-2 gap-y-1">
                          {tx.classificationStatus === 'INTERNAL_TRANSFER' && (
                            <span className="font-semibold text-purple-700 dark:text-purple-300 inline-flex items-center gap-1">
                              <span>
                                {getAccountLabel(tx.sourceAccount || 'POCHI_LA_BIASHARA')} → {getAccountLabel(tx.destinationAccount || 'MPESA_FLOAT')}
                              </span>
                              <span className="text-[11px] font-normal text-slate-500">
                                (Excluded from profit/loss totals)
                              </span>
                            </span>
                          )}
                          {tx.classificationStatus === 'BUSINESS_EXPENSE' && (
                            <span className="font-semibold text-rose-700 dark:text-rose-300">
                              Expense: {tx.expenseCategory || 'General Operating'} {tx.expensePayee ? `(Payee: ${tx.expensePayee})` : ''}
                            </span>
                          )}
                          {tx.classificationStatus === 'BUSINESS_PRODUCT' && (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                              Sale: {tx.linkedProductName || 'Product'} {tx.linkedSaleId ? `(#${tx.linkedSaleId})` : ''}
                            </span>
                          )}
                          {tx.classificationStatus === 'BUSINESS_SERVICE' && (
                            <span className="font-semibold text-sky-700 dark:text-sky-300">
                              Service: {tx.serviceLabel || tx.serviceType || 'Service'}
                            </span>
                          )}
                          {tx.classificationNote && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{tx.classificationNote}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isPending ? (
                        <>
                          {isInflow ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openModal(tx, 'product')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <Package className="w-3.5 h-3.5" />
                                <span>Product Sale</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openModal(tx, 'service')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <Briefcase className="w-3.5 h-3.5" />
                                <span>Service</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openModal(tx, 'transfer')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Pochi Sweep</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openModal(tx, 'expense')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <TrendingDown className="w-3.5 h-3.5" />
                                <span>Business Expense</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openModal(tx, 'transfer')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Bank Transfer</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openModal(tx, 'non_business')}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Personal</span>
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-3">
                          <div className="text-right font-mono-data tabular-nums">
                            <div className="text-xs font-bold text-[#103c60] dark:text-[#f1f5f9]">
                              {tx.classificationStatus === 'INTERNAL_TRANSFER'
                                ? 'Ksh 0 (transfer)'
                                : tx.classificationStatus === 'NON_BUSINESS'
                                ? 'Ksh 0 (excluded)'
                                : formatKes(contribution)}
                            </div>
                            <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                              Net Impact
                            </div>
                          </div>

                          {onCorrectClassification && (
                            <button
                              type="button"
                              onClick={() => openModal(tx, 'correction')}
                              title="Correct or reclassify transaction"
                              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Action Dialog Modal */}
      {modalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0b192c] border border-[#103c60]/15 dark:border-[#43b1d4]/25 shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#14558a] dark:text-[#43b1d4]">
                  {formatKes(modalTarget.tx.amount)} · Ref: {modalTarget.tx.referenceCode || modalTarget.tx.id.slice(0, 8)}
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  {modalTarget.mode === 'product' && 'Link Transaction to Product Sale'}
                  {modalTarget.mode === 'service' && 'Link Transaction to Service Revenue'}
                  {modalTarget.mode === 'expense' && 'Classify as Business Operating Expense'}
                  {modalTarget.mode === 'transfer' && 'Internal Account-to-Account Transfer'}
                  {modalTarget.mode === 'correction' && 'Correct / Reclassify Transaction'}
                  {modalTarget.mode === 'non_business' && 'Exclude as Personal / Non-Business'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* EXPENSE FORM */}
            {modalTarget.mode === 'expense' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Expense Category *
                  </label>
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Payee Name / Supplier *
                  </label>
                  <input
                    type="text"
                    value={expensePayee}
                    onChange={(e) => setExpensePayee(e.target.value)}
                    placeholder="e.g. Kenya Power, Landlord, Supplier"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Description / Purpose
                  </label>
                  <textarea
                    rows={2}
                    value={expenseDescription}
                    onChange={(e) => setExpenseDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  />
                </div>

                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs text-rose-800 dark:text-rose-300">
                  This outflow of {formatKes(modalTarget.tx.amount)} will be recorded in <strong>public.business_expenses</strong> and deducted from the net business balance.
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitExpense}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Record Business Expense
                  </button>
                </div>
              </div>
            )}

            {/* INTERNAL TRANSFER FORM */}
            {modalTarget.mode === 'transfer' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Source Account *
                    </label>
                    <select
                      value={transferSource}
                      onChange={(e) => setTransferSource(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                    >
                      {OPERATIONAL_ACCOUNTS.map((a) => (
                        <option key={a.code} value={a.code}>{a.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Destination Account *
                    </label>
                    <select
                      value={transferDest}
                      onChange={(e) => setTransferDest(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                    >
                      {OPERATIONAL_ACCOUNTS.map((a) => (
                        <option key={a.code} value={a.code}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Transfer Notes
                  </label>
                  <input
                    type="text"
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  />
                </div>

                <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/40 text-xs text-purple-900 dark:text-purple-300 space-y-1">
                  <div className="font-semibold">Accounting Invariant:</div>
                  <p>
                    Transfers between business accounts (e.g. <strong>Pochi → M-Pesa</strong> or <strong>M-Pesa → Co-op Bank</strong>) represent internal liquidity movements and will <strong>NOT</strong> affect business income, expenditure, or taxable profit totals.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitTransfer}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirm Internal Transfer
                  </button>
                </div>
              </div>
            )}

            {/* CORRECTION / RECLASSIFICATION FORM */}
            {modalTarget.mode === 'correction' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    New Classification Target *
                  </label>
                  <select
                    value={correctionTargetType}
                    onChange={(e) => setCorrectionTargetType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  >
                    <option value="matched_sale">Business Income (Product Sale)</option>
                    <option value="service">Business Income (Service Revenue)</option>
                    <option value="expense">Business Expenditure (Operating Expense)</option>
                    <option value="internal_transfer">Internal Account-to-Account Transfer</option>
                    <option value="personal_excluded">Personal / Non-Business</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Audit Justification / Correction Reason *
                  </label>
                  <textarea
                    rows={2}
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="e.g. Inflow was a float sweep from Pochi, not a retail product sale."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#43b1d4]"
                  />
                </div>

                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-300">
                  All prior ledger postings and inventory links will be rolled back cleanly and recorded in <strong>public.financial_event_corrections</strong>.
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitCorrection}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Submit Audited Correction
                  </button>
                </div>
              </div>
            )}

            {/* PRODUCT SALE FORM */}
            {modalTarget.mode === 'product' && (
              <div className="space-y-4">
                <div className="flex rounded-xl bg-slate-100 dark:bg-[#081220] p-1 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setProductLinkMode('new_sale')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      productLinkMode === 'new_sale'
                        ? 'bg-white dark:bg-[#14558a] text-[#103c60] dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    New Sale &amp; Inventory Deduction
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductLinkMode('existing_sale')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      productLinkMode === 'existing_sale'
                        ? 'bg-white dark:bg-[#14558a] text-[#103c60] dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Link To Existing Sale
                  </button>
                </div>

                {productLinkMode === 'new_sale' ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                        Select Product *
                      </label>
                      <input
                        type="text"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search product name..."
                        className="w-full mb-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#081220] border border-slate-200 dark:border-slate-700 text-xs"
                      />
                      <select
                        value={selectedProductId}
                        onChange={(e) => {
                          setSelectedProductId(e.target.value);
                          const p = products.find((prod) => String(prod.id) === e.target.value);
                          if (p) setProductUnitPrice(String(p.sellPrice));
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9]"
                      >
                        {filteredProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · Stock: {p.stockQty} · Sell: Ksh {p.sellPrice}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                          Quantity Sold
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={productQty}
                          onChange={(e) => setProductQty(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                          Unit Selling Price (Ksh)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={productUnitPrice}
                          onChange={(e) => setProductUnitPrice(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9]"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Choose Unlinked Sales Record
                    </label>
                    {unlinkedSales.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">No unlinked sales found in recent records.</p>
                    ) : (
                      <select
                        value={selectedExistingSaleId}
                        onChange={(e) => setSelectedExistingSaleId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9]"
                      >
                        <option value="">Select a sale...</option>
                        {unlinkedSales.map((s) => (
                          <option key={s.saleId} value={s.saleId}>
                            Sale #{s.saleId} · {s.productName} ({s.qtySold}x) · Ksh {s.totalPrice} · {s.saleDate.slice(0, 10)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitProduct}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Record Product Income
                  </button>
                </div>
              </div>
            )}

            {/* SERVICE FORM */}
            {modalTarget.mode === 'service' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Service Operation *
                  </label>
                  <select
                    value={serviceType}
                    onChange={(e) => {
                      setServiceType(e.target.value);
                      const s = SERVICE_OPERATION_OPTIONS.find((opt) => opt.code === e.target.value);
                      if (s) setServiceUnitPrice(String(s.defaultUnitPrice));
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs text-[#103c60] dark:text-[#f1f5f9]"
                  >
                    {SERVICE_OPERATION_OPTIONS.map((s) => (
                      <option key={s.code} value={s.code}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Units / Pages
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={serviceQty}
                      onChange={(e) => setServiceQty(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Unit Price (Ksh)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={serviceUnitPrice}
                      onChange={(e) => setServiceUnitPrice(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                      Discount (Ksh)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={serviceDiscount}
                      onChange={(e) => setServiceDiscount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitService}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Record Service Revenue
                  </button>
                </div>
              </div>
            )}

            {/* NON-BUSINESS FORM */}
            {modalTarget.mode === 'non_business' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#103c60] dark:text-[#f1f5f9] mb-1">
                    Exclusion Reason
                  </label>
                  <input
                    type="text"
                    value={nonBizReason}
                    onChange={(e) => setNonBizReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081220] border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>

                <p className="text-xs text-slate-500">
                  This transaction will be marked as personal/non-business and excluded from all business balance calculations. The raw record and evidence will remain preserved in the audit log.
                </p>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitNonBusiness}
                    className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirm Exclusion
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
