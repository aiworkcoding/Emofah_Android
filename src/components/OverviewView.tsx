import {
  ArrowDownLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Bell,
  Briefcase,
  Clock,
  Layers,
  Package,
  Palette,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatKes, type BusinessBalanceSummary } from '../services/financialBalance';
import type { NavTab } from '../types/app';
import { BrandMark } from './BrandMark';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
  itemCount: number;
  completedCount: number;
  reducedMotion: boolean;
  summary?: BusinessBalanceSummary;
  pendingCount?: number;
  unreadNotificationCount?: number;
}

export function OverviewView({
  onNavigate,
  itemCount,
  completedCount,
  reducedMotion,
  summary,
  pendingCount = 0,
  unreadNotificationCount = 0,
}: OverviewViewProps) {
  const tapMotion = reducedMotion ? undefined : { scale: 0.985 };

  return (
    <div className="space-y-8">
      {/* Authoritative Classified Business Balance Card */}
      {summary && (
        <section
          aria-label="Authoritative Store Financial Status"
          className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#14558a] dark:text-[#43b1d4]">
                <Receipt className="w-3.5 h-3.5" />
                <span>Classified Business Balance · Shared Supabase Ledger</span>
              </div>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#103c60] dark:text-[#f1f5f9]">
                {formatKes(summary.businessBalance)}
              </h2>
              <p className="text-xs text-[#64748b] dark:text-[#94a3b8] mt-0.5">
                (Product + Service) − Operating Expenses · Internal transfers &amp; personal excluded from profit totals
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('money')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14558a] hover:bg-[#103c60] dark:bg-[#43b1d4] dark:hover:bg-[#348fc2] text-white dark:text-[#060d18] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer self-start sm:self-auto"
              >
                <span>Open Transactions &amp; Classify</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 5-Column Financial Matrix */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0d1f36]/70 border border-emerald-500/15">
              <div className="flex items-center justify-between text-xs text-[#64748b] dark:text-[#94a3b8]">
                <span>Product Sales</span>
                <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="font-mono-data tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {formatKes(summary.businessProductNet)}
              </div>
              <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5 font-mono-data tabular-nums">
                {summary.businessProductCount} sale(s) · Deducted inventory
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0d1f36]/70 border border-sky-500/15">
              <div className="flex items-center justify-between text-xs text-[#64748b] dark:text-[#94a3b8]">
                <span>Service Revenue</span>
                <Briefcase className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="font-mono-data tabular-nums text-lg font-bold text-sky-700 dark:text-sky-400 mt-1">
                {formatKes(summary.businessServiceNet)}
              </div>
              <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5 font-mono-data tabular-nums">
                {summary.businessServiceCount} service operation(s) net
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0d1f36]/70 border border-rose-500/15">
              <div className="flex items-center justify-between text-xs text-[#64748b] dark:text-[#94a3b8]">
                <span>Operating Expenses</span>
                <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="font-mono-data tabular-nums text-lg font-bold text-rose-700 dark:text-rose-400 mt-1">
                {formatKes(summary.businessExpenseNet)}
              </div>
              <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5 font-mono-data tabular-nums">
                {summary.businessExpenseCount} expense voucher(s)
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0d1f36]/70 border border-purple-500/15">
              <div className="flex items-center justify-between text-xs text-[#64748b] dark:text-[#94a3b8]">
                <span>Internal Transfers</span>
                <ArrowRightLeft className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              </div>
              <div className="font-mono-data tabular-nums text-lg font-bold text-purple-700 dark:text-purple-400 mt-1">
                {formatKes(summary.internalTransferVolume)}
              </div>
              <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8] mt-0.5 font-mono-data tabular-nums">
                {summary.internalTransferCount} transfer(s) · 0 profit impact
              </div>
            </div>
          </div>

          {/* Pending Review & Unread Notifications Banner */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            {pendingCount > 0 && (
              <div className="flex-1 p-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/30 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                  <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    <strong>{pendingCount} transaction{pendingCount > 1 ? 's' : ''}</strong> ({formatKes(summary.pendingExcludedAmount)}) awaiting classification.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('money')}
                  className="font-semibold text-amber-900 dark:text-amber-300 hover:underline shrink-0 cursor-pointer"
                >
                  Classify →
                </button>
              </div>
            )}

            {unreadNotificationCount > 0 && (
              <div className="flex-1 p-3 rounded-xl border border-sky-300 dark:border-sky-700/60 bg-sky-50/90 dark:bg-sky-950/30 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200">
                  <Bell className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span>
                    <strong>{unreadNotificationCount} unread notification{unreadNotificationCount > 1 ? 's' : ''}</strong> from shared backend activity.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('money')}
                  className="font-semibold text-sky-900 dark:text-sky-300 hover:underline shrink-0 cursor-pointer"
                >
                  View Activity →
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Brand & Mission Banner */}
      <section className="emofah-glass rounded-3xl p-6 sm:p-10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <span className="inline-block text-xs font-semibold uppercase tracking-wider text-[#14558a] dark:text-[#43b1d4]">
              EMOFAH AGENCIES · SHARED FINANCIAL ARCHITECTURE
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#103c60] dark:text-[#f1f5f9]">
              Equipping Work. Enabling Progress.
            </h1>
            <p className="text-sm sm:text-base text-[#475569] dark:text-[#94a3b8] leading-relaxed">
              Unified financial data model shared across Windows Desktop POS, Native Android mobile clients, and Storefront operations. Complete visibility of all money movements with zero-loss audit history.
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-col gap-3 shrink-0">
            <motion.button
              whileTap={tapMotion}
              type="button"
              onClick={() => onNavigate('money')}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#14558a] hover:bg-[#103c60] dark:bg-[#43b1d4] dark:hover:bg-[#348fc2] text-white dark:text-[#060d18] font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span>Transactions &amp; Classification</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
            <motion.button
              whileTap={tapMotion}
              type="button"
              onClick={() => onNavigate('truth-mirror')}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl emofah-glass-subtle text-[#103c60] dark:text-[#f1f5f9] font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
              <span>Truth Mirror &amp; Matrix</span>
            </motion.button>
          </div>
        </div>
      </section>

      {/* Quick Nav Cards */}
      <section
        aria-label="Application Sections"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        <motion.div
          whileTap={tapMotion}
          onClick={() => onNavigate('money')}
          className="emofah-glass rounded-2xl p-5 space-y-2 hover:border-[#14558a]/30 dark:hover:border-[#43b1d4]/30 transition-all cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 flex items-center justify-center text-[#14558a] dark:text-[#43b1d4]">
            <Receipt className="w-4 h-4" />
          </div>
          <h3 className="font-display text-base font-bold text-[#103c60] dark:text-[#f1f5f9]">
            Shared Financial Events
          </h3>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8] leading-relaxed">
            Review live M-Pesa inflows, business expenses, and internal sweeps (Pochi ↔ M-Pesa ↔ Co-op Bank).
          </p>
        </motion.div>

        <motion.div
          whileTap={tapMotion}
          onClick={() => onNavigate('truth-mirror')}
          className="emofah-glass rounded-2xl p-5 space-y-2 hover:border-[#14558a]/30 dark:hover:border-[#43b1d4]/30 transition-all cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 flex items-center justify-center text-[#14558a] dark:text-[#43b1d4]">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h3 className="font-display text-base font-bold text-[#103c60] dark:text-[#f1f5f9]">
            Backend Truth Mirror
          </h3>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8] leading-relaxed">
            Forensic audit matrix comparing all 42 tables, RLS policies, Realtime publications, and RPC contracts.
          </p>
        </motion.div>

        <motion.div
          whileTap={tapMotion}
          onClick={() => onNavigate('backend')}
          className="emofah-glass rounded-2xl p-5 space-y-2 hover:border-[#14558a]/30 dark:hover:border-[#43b1d4]/30 transition-all cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 flex items-center justify-center text-[#14558a] dark:text-[#43b1d4]">
            <Layers className="w-4 h-4" />
          </div>
          <h3 className="font-display text-base font-bold text-[#103c60] dark:text-[#f1f5f9]">
            Backend Setup &amp; Migration
          </h3>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8] leading-relaxed">
            Deploy DESKTOP-SHARED-FINANCIAL-MIGRATION.sql to establish canonical schemas and bidirectional triggers.
          </p>
        </motion.div>
      </section>
    </div>
  );
}
