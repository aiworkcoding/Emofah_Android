import { useState, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Database,
  FileCode2,
  Table,
  Search,
  Copy,
  Check,
  Download,
  AlertTriangle,
  HardDrive,
  KeyRound,
  ChevronRight,
  Code,
  Layers,
  Sparkles,
  Info,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  truthMirrorData,
  getRelationList,
  getTableColumns,
  getFunctionList,
  generateRlsRemediationSql,
  generateSearchPathRemediationSql,
  generateFkMismatchRemediationSql,
  type RelationFilter,
} from '../services/truthMirrorService';
import type { PublicRelationItem, PublicFunctionItem, FkMismatchItem } from '../types/truthMirror';

type ActiveSubTab =
  | 'overview'
  | 'relations'
  | 'security'
  | 'functions'
  | 'dictionary'
  | 'storage'
  | 'snapshot';

interface TruthMirrorMatrixViewProps {
  reducedMotion?: boolean;
}

export function TruthMirrorMatrixView({ reducedMotion = false }: TruthMirrorMatrixViewProps) {
  const [subTab, setSubTab] = useState<ActiveSubTab>('overview');

  // Search & Filters for Relations
  const [relSearch, setRelSearch] = useState('');
  const [relFilter, setRelFilter] = useState<RelationFilter>('all');
  const [selectedRelation, setSelectedRelation] = useState<PublicRelationItem | null>(null);

  // Search & Filters for Functions
  const [funcSearch, setFuncSearch] = useState('');
  const [funcFilter, setFuncFilter] = useState<'all' | 'definer' | 'invoker'>('all');

  // Schema Dictionary Selected Table
  const [selectedDictionaryTable, setSelectedDictionaryTable] = useState<string>('products');
  const [dictSearch, setDictSearch] = useState('');

  // Copy States
  const [copiedRlsSql, setCopiedRlsSql] = useState(false);
  const [copiedSearchPathSql, setCopiedSearchPathSql] = useState(false);
  const [copiedFkSql, setCopiedFkSql] = useState(false);
  const [copiedTableSchema, setCopiedTableSchema] = useState(false);

  // Filtered Relations
  const filteredRelations = useMemo(() => {
    return getRelationList(relSearch, relFilter);
  }, [relSearch, relFilter]);

  // Filtered Functions
  const filteredFunctions = useMemo(() => {
    return getFunctionList(funcSearch, funcFilter);
  }, [funcSearch, funcFilter]);

  // Dictionary Tables list
  const dictionaryTableNames = useMemo(() => {
    const names = Object.keys(truthMirrorData.public_columns_by_table).sort();
    if (!dictSearch.trim()) return names;
    const q = dictSearch.toLowerCase().trim();
    return names.filter((n) => n.toLowerCase().includes(q));
  }, [dictSearch]);

  const dictionaryColumns = useMemo(() => {
    return getTableColumns(selectedDictionaryTable);
  }, [selectedDictionaryTable]);

  // Selected Relation Columns
  const selectedRelationColumns = useMemo(() => {
    if (!selectedRelation) return [];
    return getTableColumns(selectedRelation.name);
  }, [selectedRelation]);

  const handleCopy = (text: string, setter: (val: boolean) => void) => {
    navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  const handleDownloadMatrixJson = () => {
    const blob = new Blob([JSON.stringify(truthMirrorData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EMOFAH_Backend_Truth_Mirror_Matrix_${truthMirrorData.snapshot_date}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const inventory = truthMirrorData.inventory_counts;
  const review = truthMirrorData.observed_review_items;
  const derived = truthMirrorData.derived_matrices;

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#14558a] dark:text-[#43b1d4]">
              <Database className="w-4 h-4" />
              <span>EMOFAH Backend Truth Mirror & Matrix v{truthMirrorData.bundle_version}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#103c60] dark:text-[#f1f5f9]">
              Consolidated Backend Reality Mirror
            </h1>
            <p className="text-sm text-[#475569] dark:text-[#94a3b8] max-w-2xl">
              Verified operational snapshot of the shared Supabase PostgreSQL backend.
              Audits 189 public relations, 2,914 columns, 353 functions, RLS status, and security gaps.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748b] dark:text-[#94a3b8] pt-1">
              <span>Snapshot: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{truthMirrorData.snapshot_date}</strong></span>
              <span>·</span>
              <span>PostgreSQL: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{truthMirrorData.database_identity.postgres_version || '17.6'}</strong></span>
              <span>·</span>
              <span>Follow-Up Rows: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{truthMirrorData.follow_up_snapshot_summary.row_count?.toLocaleString()}</strong></span>
              <span>·</span>
              <span>Timezone: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{truthMirrorData.database_identity.timezone || 'UTC'}</strong></span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMatrixJson}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Matrix JSON</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0c1a2c]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14]">
            <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Public Relations</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
              189
            </div>
            <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
              183 tables · 6 views
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0c1a2c]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14]">
            <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Total Columns</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
              {inventory.columns?.toLocaleString() || '2,914'}
            </div>
            <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
              Across all schemas
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0c1a2c]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14]">
            <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Public Functions</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
              353
            </div>
            <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
              {inventory.routines || 462} total in DB
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-[#0c1a2c]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14]">
            <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Active RLS Policies</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-[#14558a] dark:text-[#43b1d4] mt-0.5">
              {inventory.rls_policies || 241}
            </div>
            <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8] mt-0.5">
              Enforcing row security
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">RLS 0-Policy Gaps</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-300 mt-0.5">
              {review.public_rls_tables_without_policy_count || 27}
            </div>
            <div className="text-[10px] text-amber-600/80 dark:text-amber-300/70 mt-0.5">
              RLS on, 0 policies
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Security Definers</div>
            <div className="font-mono-data text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-300 mt-0.5">
              {derived.security_definer_without_routine_search_path?.length || 32}
            </div>
            <div className="text-[10px] text-amber-600/80 dark:text-amber-300/70 mt-0.5">
              Missing search_path
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {[
          { id: 'overview', label: 'Executive Matrix', icon: Layers },
          { id: 'relations', label: 'Public Relations (189)', icon: Table },
          { id: 'security', label: 'Security & Remediation', icon: ShieldAlert },
          { id: 'functions', label: 'RPC Functions (353)', icon: Code },
          { id: 'dictionary', label: 'Schema Dictionary', icon: FileCode2 },
          { id: 'storage', label: 'Storage Buckets (3)', icon: HardDrive },
          { id: 'snapshot', label: 'Snapshot Explorer', icon: Database },
        ].map(({ id, label, icon: Icon }) => {
          const isActive = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id as ActiveSubTab)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-2 transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] shadow-sm'
                  : 'bg-white/60 dark:bg-[#0e2136]/60 text-[#475569] dark:text-[#94a3b8] hover:bg-white dark:hover:bg-[#132945] hover:text-[#103c60] dark:hover:text-[#f1f5f9]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXECUTIVE MATRIX & OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Critical Security Findings Box */}
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4 border-l-4 border-amber-500">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                <h3 className="font-display text-base font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  Truth Mirror Security Audit Highlights
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('security')}
                className="text-xs font-semibold text-[#14558a] dark:text-[#43b1d4] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View Full Audit & Fixes</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] space-y-1.5">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  27 RLS Tables Missing Policies
                </div>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
                  Tables have row-level security enabled, but contain 0 policies. In PostgreSQL/Supabase,
                  any unprivileged query against these returns empty or permission denied.
                </p>
                <div className="text-[11px] font-mono-data text-[#103c60] dark:text-[#cbd5e1] truncate pt-1">
                  android_audit_events, android_financial_idempotency...
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] space-y-1.5">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  32 Security Definer Routines Without Search Path
                </div>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
                  Functions run with elevated creator permissions without locking <code className="font-mono-data">search_path</code>.
                  Vulnerable to malicious schema shadowing.
                </p>
                <div className="text-[11px] font-mono-data text-[#103c60] dark:text-[#cbd5e1] truncate pt-1">
                  _serialize_financial_event, claim_financial_event...
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] space-y-1.5">
                <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                  12 Foreign Key Type Differences
                </div>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
                  Mismatched source vs target types (e.g. <code className="font-mono-data">integer</code> vs <code className="font-mono-data">bigint</code>).
                  Causes implicit typecasts during joins and potential overflow.
                </p>
                <div className="text-[11px] font-mono-data text-[#103c60] dark:text-[#cbd5e1] truncate pt-1">
                  android_order_sale_conversion_items.product_id
                </div>
              </div>
            </div>
          </div>

          {/* Database Identity & Schema Inventory Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="emofah-glass rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-sm font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
                <span>Database Identity & Runtime Environment</span>
              </h3>

              <div className="divide-y divide-[#103c60]/[0.06] dark:divide-[#43b1d4]/[0.1] text-xs">
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-[#64748b] dark:text-[#94a3b8]">Database Name</span>
                  <span className="font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                    {truthMirrorData.database_identity.database_name || 'postgres'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-[#64748b] dark:text-[#94a3b8]">PostgreSQL Engine Version</span>
                  <span className="font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                    {truthMirrorData.database_identity.postgres_version || '17.6'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-[#64748b] dark:text-[#94a3b8]">Executing Role</span>
                  <span className="font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                    {truthMirrorData.database_identity.executing_user || 'postgres'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-[#64748b] dark:text-[#94a3b8]">Default Search Path</span>
                  <span className="font-mono-data text-[11px] text-[#103c60] dark:text-[#f1f5f9] max-w-xs truncate">
                    {truthMirrorData.database_identity.search_path || '"$user", public, extensions'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-[#64748b] dark:text-[#94a3b8]">Active Extensions</span>
                  <span className="font-mono-data font-semibold text-[#14558a] dark:text-[#43b1d4]">
                    {truthMirrorData.extensions?.length || 5} extensions
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8] mb-2">Installed PostgreSQL Extensions:</div>
                <div className="flex flex-wrap gap-1.5">
                  {(truthMirrorData.extensions || []).map((ext) => (
                    <span
                      key={ext.extension_name}
                      className="px-2.5 py-1 rounded-lg bg-white/70 dark:bg-[#132945]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.15] text-[11px] font-mono-data text-[#103c60] dark:text-[#f1f5f9]"
                    >
                      {ext.extension_name} <span className="text-[#64748b] dark:text-[#94a3b8]">v{ext.installed_version}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="emofah-glass rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-sm font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
                <span>Object Scope & Catalog Distribution</span>
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1]">
                  <div className="text-[#64748b] dark:text-[#94a3b8]">Relations in Core Catalog</div>
                  <div className="font-mono-data text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
                    {inventory.relations_in_earlier_core_catalog || 241}
                  </div>
                  <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">189 public · 27 auth · 10 storage</div>
                </div>

                <div className="p-3 rounded-xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1]">
                  <div className="text-[#64748b] dark:text-[#94a3b8]">Database Triggers</div>
                  <div className="font-mono-data text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
                    {inventory.triggers?.toLocaleString() || '1,548'}
                  </div>
                  <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">Operational audit & sync</div>
                </div>

                <div className="p-3 rounded-xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1]">
                  <div className="text-[#64748b] dark:text-[#94a3b8]">Constraints & FKs</div>
                  <div className="font-mono-data text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
                    {inventory.constraints?.toLocaleString() || '1,144'}
                  </div>
                  <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">Data integrity constraints</div>
                </div>

                <div className="p-3 rounded-xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1]">
                  <div className="text-[#64748b] dark:text-[#94a3b8]">Database Indexes</div>
                  <div className="font-mono-data text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] mt-0.5">
                    {inventory.indexes?.toLocaleString() || '692'}
                  </div>
                  <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">B-Tree & GIN performance</div>
                </div>
              </div>

              <div className="pt-2 text-xs text-[#64748b] dark:text-[#94a3b8] flex items-center justify-between">
                <span>Custom Types / Enums: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{inventory.custom_types || 256}</strong></span>
                <span>DB Roles: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{inventory.roles || 31}</strong></span>
                <span>Sequences: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{inventory.sequences || 78}</strong></span>
              </div>
            </div>
          </div>

          {/* Role Privilege Breakdown Table */}
          <div className="emofah-glass rounded-3xl p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
              <span>Effective Role Privilege Distribution</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] text-[#64748b] dark:text-[#94a3b8]">
                    <th className="py-2.5 pr-4 font-semibold">PostgreSQL Role</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SELECT (Tables)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">INSERT (Tables)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">UPDATE (Tables)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">DELETE (Tables)</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">EXECUTE (Functions)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06]">
                  {(derived.effective_table_privilege_summary || []).map((row) => {
                    const funcPriv = derived.effective_function_execute_summary?.find(
                      (f) => f.role_name === row.role_name
                    );
                    return (
                      <tr key={row.role_name} className="hover:bg-white/40 dark:hover:bg-[#132945]/40 transition-colors">
                        <td className="py-2.5 pr-4 font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                          {row.role_name}
                        </td>
                        <td className="py-2.5 px-3 font-mono-data text-right text-[#475569] dark:text-[#cbd5e1]">
                          {row.tables_with_select}
                        </td>
                        <td className="py-2.5 px-3 font-mono-data text-right text-[#475569] dark:text-[#cbd5e1]">
                          {row.tables_with_insert}
                        </td>
                        <td className="py-2.5 px-3 font-mono-data text-right text-[#475569] dark:text-[#cbd5e1]">
                          {row.tables_with_update}
                        </td>
                        <td className="py-2.5 px-3 font-mono-data text-right text-[#475569] dark:text-[#cbd5e1]">
                          {row.tables_with_delete}
                        </td>
                        <td className="py-2.5 pl-3 font-mono-data text-right font-semibold text-[#14558a] dark:text-[#43b1d4]">
                          {funcPriv?.functions_with_execute ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PUBLIC RELATIONS (189) */}
      {subTab === 'relations' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]" />
              <input
                type="text"
                value={relSearch}
                onChange={(e) => setRelSearch(e.target.value)}
                placeholder="Search 189 relations or policies..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white/80 dark:bg-[#0c1a2c]/80 border border-[#103c60]/[0.1] dark:border-[#43b1d4]/[0.2] text-xs font-mono-data placeholder:font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#43b1d4]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: `All (${truthMirrorData.derived_matrices.public_relation_rls_matrix.length})` },
                { id: 'protected', label: 'RLS Protected' },
                { id: 'gap', label: '0-Policy Gaps' },
                { id: 'views', label: 'Views (6)' },
              ].map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRelFilter(id as RelationFilter)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    relFilter === id
                      ? 'bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] font-semibold'
                      : 'bg-white/60 dark:bg-[#0e2136]/60 text-[#64748b] dark:text-[#94a3b8] hover:text-[#103c60] dark:hover:text-[#f1f5f9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="emofah-glass rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] bg-[#103c60]/[0.02] dark:bg-[#43b1d4]/[0.03] text-[#64748b] dark:text-[#94a3b8]">
                    <th className="py-3 px-4 font-semibold">Relation Name</th>
                    <th className="py-3 px-3 font-semibold">Kind</th>
                    <th className="py-3 px-3 font-semibold">RLS Status</th>
                    <th className="py-3 px-3 font-semibold">Policies</th>
                    <th className="py-3 px-4 font-semibold text-right">Columns & Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06]">
                  {filteredRelations.map((rel) => {
                    const clean = rel.name.replace(/^public\./, '');
                    const colCount = truthMirrorData.public_columns_by_table[clean]?.length ?? 0;
                    const isGap = rel.rls_enabled && rel.policy_count === 0;

                    return (
                      <tr
                        key={rel.name}
                        onClick={() => setSelectedRelation(rel)}
                        className={`hover:bg-[#14558a]/[0.05] dark:hover:bg-[#43b1d4]/[0.08] transition-colors cursor-pointer ${
                          selectedRelation?.name === rel.name
                            ? 'bg-[#14558a]/[0.08] dark:bg-[#43b1d4]/[0.12]'
                            : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                          {rel.name}
                        </td>
                        <td className="py-3 px-3">
                          <span className="text-[11px] font-mono-data uppercase text-[#64748b] dark:text-[#94a3b8]">
                            {rel.kind}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {isGap ? (
                            <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Enabled (0 Policies)</span>
                            </span>
                          ) : rel.rls_enabled ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Enabled ({rel.policy_count})</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[#64748b] dark:text-[#94a3b8]">
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Disabled</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[#64748b] dark:text-[#94a3b8] max-w-xs truncate">
                          {rel.policy_names && rel.policy_names.length > 0
                            ? rel.policy_names.join(', ')
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="font-mono-data text-[#14558a] dark:text-[#43b1d4] font-semibold">
                            {colCount} cols
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Table Details Drawer / Modal */}
          {selectedRelation && (
            <div className="emofah-glass rounded-3xl p-6 space-y-4 border-2 border-[#14558a]/20 dark:border-[#43b1d4]/30">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Selected Relation Specification</div>
                  <h3 className="font-mono-data text-lg font-bold text-[#103c60] dark:text-[#f1f5f9]">
                    {selectedRelation.name}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDictionaryTable(selectedRelation.name.replace(/^public\./, ''));
                      setSubTab('dictionary');
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 text-[#14558a] dark:text-[#43b1d4] text-xs font-semibold hover:bg-[#14558a]/20 transition-colors cursor-pointer"
                  >
                    Open in Schema Dictionary
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRelation(null)}
                    className="min-h-[38px] px-3 rounded-xl bg-white/60 dark:bg-[#0c1a2c]/60 text-[#64748b] dark:text-[#94a3b8] text-xs font-semibold hover:bg-white dark:hover:bg-[#132945] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* RLS Policies on this relation */}
              <div className="p-4 rounded-2xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1] space-y-2">
                <div className="text-xs font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                  Configured RLS Policies ({selectedRelation.policy_count})
                </div>
                {selectedRelation.policy_names.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedRelation.policy_names.map((p) => (
                      <span
                        key={p}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono-data text-xs"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-amber-600 dark:text-amber-400">
                    No policies defined on this relation. If RLS is enabled, staff/client queries are rejected.
                  </div>
                )}
              </div>

              {/* Columns list */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                  Audited Columns ({selectedRelationColumns.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {selectedRelationColumns.map((col) => (
                    <div
                      key={col.name}
                      className="p-2.5 rounded-xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.06] dark:border-[#43b1d4]/[0.1] text-xs space-y-0.5"
                    >
                      <div className="font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9] truncate">
                        {col.name}
                      </div>
                      <div className="font-mono-data text-[11px] text-[#14558a] dark:text-[#43b1d4]">
                        {col.type}
                      </div>
                      <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                        {col.nullable ? 'nullable' : 'NOT NULL'}
                        {col.default ? ` · def: ${col.default}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SECURITY AUDIT & REMEDIATION */}
      {subTab === 'security' && (
        <div className="space-y-6">
          {/* Section 1: 27 RLS Tables Without Policies */}
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Issue 1: RLS Enabled Without Policies (27 Tables)</span>
                </div>
                <h3 className="font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  Public Tables with Inaccessible RLS Gap
                </h3>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8] max-w-xl">
                  PostgreSQL enforces default-deny when RLS is active with 0 policies.
                  Authenticated staff or Android clients cannot read or write unless policies are added.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopy(generateRlsRemediationSql(), setCopiedRlsSql)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
              >
                {copiedRlsSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedRlsSql ? 'Copied Remediation SQL!' : 'Copy RLS Fix Script'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-2">
              {(review.public_tables_rls_enabled_but_no_policies || []).map((t) => (
                <div
                  key={t}
                  className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-mono-data text-amber-800 dark:text-amber-300 truncate"
                  title={t}
                >
                  public.{t}
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: 32 Security Definers without search_path */}
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Issue 2: SECURITY DEFINER Search Path Vulnerability (32 Functions)</span>
                </div>
                <h3 className="font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  Functions Missing Immutable Routine Search Path
                </h3>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8] max-w-xl">
                  Without an explicit <code className="font-mono-data">search_path = public, pg_temp</code>,
                  a SECURITY DEFINER routine can execute malicious objects if an attacker injects a temporary schema.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopy(generateSearchPathRemediationSql(), setCopiedSearchPathSql)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
              >
                {copiedSearchPathSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSearchPathSql ? 'Copied Hardening SQL!' : 'Copy Search Path Hardening Script'}</span>
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {(derived.security_definer_without_routine_search_path || []).map((fn) => (
                <div
                  key={`${fn.schema_name}.${fn.routine_name}`}
                  className="p-2.5 rounded-xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] flex items-center justify-between text-xs"
                >
                  <span className="font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                    {fn.schema_name}.{fn.routine_name}()
                  </span>
                  <span className="text-[11px] font-mono-data text-amber-600 dark:text-amber-400">
                    has_routine_search_path: false
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: 12 Foreign Key Type Mismatches */}
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <Layers className="w-4 h-4" />
                  <span>Issue 3: Foreign Key Type Mismatches (12 Rows)</span>
                </div>
                <h3 className="font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  Source vs Target Column Type Inconsistencies
                </h3>
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8] max-w-xl">
                  When a referencing foreign key column is defined as <code className="font-mono-data">integer</code> while the primary key is <code className="font-mono-data">bigint</code>,
                  PostgreSQL cannot use primary key indexes efficiently and risks overflow when IDs grow.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopy(generateFkMismatchRemediationSql(), setCopiedFkSql)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
              >
                {copiedFkSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedFkSql ? 'Copied FK SQL!' : 'Copy FK Alignment Script'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] text-[#64748b] dark:text-[#94a3b8]">
                    <th className="py-2.5 pr-3 font-semibold">Foreign Key</th>
                    <th className="py-2.5 px-3 font-semibold">Source Column (Type)</th>
                    <th className="py-2.5 px-3 font-semibold">Target Column (Type)</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06]">
                  {(derived.foreign_key_type_differences || []).map((fk: FkMismatchItem) => (
                    <tr key={fk.foreign_key_name} className="hover:bg-white/40 dark:hover:bg-[#132945]/40 transition-colors">
                      <td className="py-2.5 pr-3 font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                        {fk.foreign_key_name}
                      </td>
                      <td className="py-2.5 px-3 font-mono-data text-[#103c60] dark:text-[#cbd5e1]">
                        {fk.source_table}.{fk.source_column}{' '}
                        <span className="text-amber-600 dark:text-amber-400 font-bold">({fk.source_type})</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono-data text-[#103c60] dark:text-[#cbd5e1]">
                        {fk.target_table}.{fk.target_column}{' '}
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">({fk.target_type})</span>
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <span className="text-[10px] font-bold font-mono-data px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                          {fk.comparison_result}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: RPC FUNCTIONS CATALOG (353) */}
      {subTab === 'functions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]" />
              <input
                type="text"
                value={funcSearch}
                onChange={(e) => setFuncSearch(e.target.value)}
                placeholder="Search 353 functions, arguments, return types..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white/80 dark:bg-[#0c1a2c]/80 border border-[#103c60]/[0.1] dark:border-[#43b1d4]/[0.2] text-xs font-mono-data placeholder:font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#43b1d4]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: `All (${truthMirrorData.public_functions.length})` },
                { id: 'definer', label: 'Security Definer' },
                { id: 'invoker', label: 'Security Invoker' },
              ].map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFuncFilter(id as 'all' | 'definer' | 'invoker')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    funcFilter === id
                      ? 'bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] font-semibold'
                      : 'bg-white/60 dark:bg-[#0e2136]/60 text-[#64748b] dark:text-[#94a3b8] hover:text-[#103c60] dark:hover:text-[#f1f5f9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="emofah-glass rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] bg-[#103c60]/[0.02] dark:bg-[#43b1d4]/[0.03] text-[#64748b] dark:text-[#94a3b8]">
                    <th className="py-3 px-4 font-semibold">Routine Name</th>
                    <th className="py-3 px-3 font-semibold">Arguments</th>
                    <th className="py-3 px-3 font-semibold">Return Type</th>
                    <th className="py-3 px-3 font-semibold">Security Mode</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06]">
                  {filteredFunctions.map((fn: PublicFunctionItem) => (
                    <tr key={`${fn.schema}.${fn.name}`} className="hover:bg-[#14558a]/[0.04] dark:hover:bg-[#43b1d4]/[0.06] transition-colors">
                      <td className="py-3 px-4 font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                        {fn.name}
                      </td>
                      <td className="py-3 px-3 font-mono-data text-[11px] text-[#64748b] dark:text-[#94a3b8] max-w-sm truncate" title={fn.args}>
                        {fn.args || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono-data text-[#14558a] dark:text-[#43b1d4] font-medium">
                        {fn.return_type}
                      </td>
                      <td className="py-3 px-3">
                        {fn.security_definer ? (
                          <span className="font-mono-data text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300">
                            DEFINER
                          </span>
                        ) : (
                          <span className="font-mono-data text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                            INVOKER
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const sig = `SELECT public.${fn.name}(${fn.args});`;
                            navigator.clipboard.writeText(sig);
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/60 dark:bg-[#0c1a2c]/60 text-[11px] font-medium text-[#14558a] dark:text-[#43b1d4] hover:bg-white dark:hover:bg-[#132945] transition-colors cursor-pointer"
                        >
                          Copy Call
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SCHEMA DICTIONARY */}
      {subTab === 'dictionary' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Table List Column */}
          <div className="emofah-glass rounded-3xl p-4 space-y-3 md:col-span-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]" />
              <input
                type="text"
                value={dictSearch}
                onChange={(e) => setDictSearch(e.target.value)}
                placeholder="Filter tables..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-white/70 dark:bg-[#0c1a2c]/70 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.15] text-xs font-mono-data focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#43b1d4]"
              />
            </div>

            <div className="max-h-[500px] overflow-y-auto divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06] pr-1">
              {dictionaryTableNames.map((tbl) => (
                <button
                  key={tbl}
                  type="button"
                  onClick={() => setSelectedDictionaryTable(tbl)}
                  className={`w-full min-h-[38px] px-3 py-2 text-left text-xs font-mono-data rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                    selectedDictionaryTable === tbl
                      ? 'bg-[#14558a] dark:bg-[#43b1d4] text-white dark:text-[#060d18] font-bold'
                      : 'text-[#475569] dark:text-[#cbd5e1] hover:bg-[#103c60]/[0.05] dark:hover:bg-[#43b1d4]/[0.08]'
                  }`}
                >
                  <span className="truncate">{tbl}</span>
                  <span className="text-[10px] opacity-70">
                    {truthMirrorData.public_columns_by_table[tbl]?.length || 0}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Table Schema Specification */}
          <div className="emofah-glass rounded-3xl p-6 space-y-4 md:col-span-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">Public Schema Table Dictionary</div>
                <h3 className="font-mono-data text-xl font-bold text-[#103c60] dark:text-[#f1f5f9]">
                  public.{selectedDictionaryTable}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => {
                  const schemaTxt = dictionaryColumns
                    .map((c) => `${c.name}: ${c.type} ${c.nullable ? 'NULL' : 'NOT NULL'}${c.default ? ` DEFAULT ${c.default}` : ''}`)
                    .join('\n');
                  handleCopy(schemaTxt, setCopiedTableSchema);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 text-[#14558a] dark:text-[#43b1d4] text-xs font-semibold hover:bg-[#14558a]/20 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedTableSchema ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedTableSchema ? 'Copied Columns!' : 'Copy Schema'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] text-[#64748b] dark:text-[#94a3b8]">
                    <th className="py-2.5 pr-3 font-semibold">Column</th>
                    <th className="py-2.5 px-3 font-semibold">Postgres Type</th>
                    <th className="py-2.5 px-3 font-semibold">Nullable</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">Default Expression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#103c60]/[0.04] dark:divide-[#43b1d4]/[0.06]">
                  {dictionaryColumns.map((col) => (
                    <tr key={col.name} className="hover:bg-white/40 dark:hover:bg-[#132945]/40 transition-colors">
                      <td className="py-2.5 pr-3 font-mono-data font-semibold text-[#103c60] dark:text-[#f1f5f9]">
                        {col.name}
                      </td>
                      <td className="py-2.5 px-3 font-mono-data text-[#14558a] dark:text-[#43b1d4]">
                        {col.type}
                      </td>
                      <td className="py-2.5 px-3">
                        {col.nullable ? (
                          <span className="text-[#64748b] dark:text-[#94a3b8]">YES</span>
                        ) : (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400 font-mono-data text-[10px]">
                            NO (REQUIRED)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 font-mono-data text-[11px] text-right text-[#64748b] dark:text-[#94a3b8]">
                        {col.default || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: STORAGE BUCKETS (3) */}
      {subTab === 'storage' && (
        <div className="space-y-6">
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-[#14558a] dark:text-[#43b1d4]" />
              <span>Supabase Storage Buckets ({truthMirrorData.storage_buckets.length})</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {truthMirrorData.storage_buckets.map((b) => {
                const stats = truthMirrorData.storage_object_statistics?.find((s) => s.bucket_id === b.id);
                return (
                  <div
                    key={b.id}
                    className="p-5 rounded-2xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.14] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-data font-bold text-sm text-[#103c60] dark:text-[#f1f5f9]">
                        {b.id}
                      </span>
                      <span
                        className={`text-[10px] font-bold font-mono-data px-2 py-0.5 rounded ${
                          b.public
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        {b.public ? 'PUBLIC' : 'PRIVATE'}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-[#64748b] dark:text-[#94a3b8]">
                      <div>
                        Stored Objects: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">{stats?.object_count ?? '—'}</strong>
                      </div>
                      <div>
                        Total Size: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">
                          {stats?.total_reported_object_bytes
                            ? `${(stats.total_reported_object_bytes / 1024 / 1024).toFixed(1)} MB`
                            : '—'}
                        </strong>
                      </div>
                      <div>
                        Max File Size: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">
                          {b.file_size_limit ? `${(b.file_size_limit / 1024 / 1024).toFixed(0)} MB` : 'Default'}
                        </strong>
                      </div>
                      <div>
                        Allowed MIME Types: <strong className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">
                          {b.allowed_mime_types ? b.allowed_mime_types.join(', ') : 'Any'}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Storage RLS Policy Definitions */}
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#14558a] dark:text-[#43b1d4]" />
              <span>Storage Object Security Policies ({derived.storage_object_policy_definitions.length})</span>
            </h3>

            <div className="divide-y divide-[#103c60]/[0.06] dark:divide-[#43b1d4]/[0.1] text-xs">
              {derived.storage_object_policy_definitions.map((sp, idx) => (
                <div key={idx} className="py-3 space-y-1">
                  <div className="flex items-center justify-between font-mono-data font-semibold">
                    <span className="text-[#103c60] dark:text-[#f1f5f9]">{sp.policy}</span>
                    <span className="text-[11px] text-[#14558a] dark:text-[#43b1d4] uppercase font-bold">
                      {sp.command}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-data text-[#64748b] dark:text-[#94a3b8]">
                    {sp.using ? `USING: ${sp.using}` : ''}
                    {sp.with_check ? ` WITH CHECK: ${sp.with_check}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: SNAPSHOT RAW EXPLORER */}
      {subTab === 'snapshot' && (
        <div className="space-y-6">
          <div className="emofah-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#103c60] dark:text-[#f1f5f9] flex items-center gap-2">
              <Database className="w-5 h-5 text-[#14558a] dark:text-[#43b1d4]" />
              <span>Follow-Up SQL Snapshot Audit (4,474 Rows)</span>
            </h3>
            <p className="text-sm text-[#475569] dark:text-[#94a3b8] max-w-2xl">
              Generated from the direct SQL snapshot script executing with service-level PostgreSQL privileges.
              Detailed section breakdown below.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
              {Object.entries(truthMirrorData.follow_up_snapshot_summary.section_counts || {}).map(([sec, count]) => (
                <div
                  key={sec}
                  className="p-3 rounded-xl bg-white/60 dark:bg-[#0c1a2c]/60 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] flex items-center justify-between text-xs"
                >
                  <span className="font-mono-data text-[#103c60] dark:text-[#cbd5e1] truncate mr-2">{sec}</span>
                  <span className="font-mono-data font-bold text-[#14558a] dark:text-[#43b1d4]">
                    {count} rows
                  </span>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-white/50 dark:bg-[#0c1a2c]/50 border border-[#103c60]/[0.08] dark:border-[#43b1d4]/[0.12] space-y-2 mt-4">
              <div className="text-xs font-semibold text-[#103c60] dark:text-[#f1f5f9]">Active Truth Mirror Matrix Dataset</div>
              <div className="text-xs text-[#64748b] dark:text-[#94a3b8]">
                Bundled Source: <code className="font-mono-data text-[#103c60] dark:text-[#f1f5f9]">src/data/truthMirrorMatrix.json</code>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleDownloadMatrixJson}
                  className="min-h-[38px] px-4 rounded-xl bg-[#14558a]/10 dark:bg-[#43b1d4]/15 text-[#14558a] dark:text-[#43b1d4] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14558a]/20 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Matrix JSON</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
