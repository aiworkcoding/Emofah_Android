import rawData from '../data/truthMirrorMatrix.json';
import type {
  TruthMirrorBundle,
  PublicRelationItem,
  PublicColumnItem,
  PublicFunctionItem,
  FkMismatchItem,
  SecurityDefinerRoutine,
} from '../types/truthMirror';

export const truthMirrorData: TruthMirrorBundle = rawData as unknown as TruthMirrorBundle;

export type RelationFilter = 'all' | 'protected' | 'gap' | 'views';

export function getRelationList(
  query: string = '',
  filter: RelationFilter = 'all'
): PublicRelationItem[] {
  let list = truthMirrorData.derived_matrices.public_relation_rls_matrix || [];

  if (filter === 'protected') {
    list = list.filter((r) => r.rls_enabled && r.policy_count > 0);
  } else if (filter === 'gap') {
    list = list.filter((r) => r.rls_enabled && r.policy_count === 0);
  } else if (filter === 'views') {
    list = list.filter((r) => r.kind === 'view');
  }

  if (query.trim()) {
    const q = query.toLowerCase().trim();
    list = list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.policy_names.some((p) => p.toLowerCase().includes(q))
    );
  }

  return list;
}

export function getTableColumns(tableName: string): PublicColumnItem[] {
  const cleanName = tableName.replace(/^public\./, '');
  return truthMirrorData.public_columns_by_table[cleanName] || [];
}

export function getFunctionList(
  query: string = '',
  securityFilter: 'all' | 'definer' | 'invoker' = 'all'
): PublicFunctionItem[] {
  let list = truthMirrorData.public_functions || [];

  if (securityFilter === 'definer') {
    list = list.filter((f) => f.security_definer);
  } else if (securityFilter === 'invoker') {
    list = list.filter((f) => !f.security_definer);
  }

  if (query.trim()) {
    const q = query.toLowerCase().trim();
    list = list.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.args.toLowerCase().includes(q) ||
        f.return_type.toLowerCase().includes(q) ||
        f.comment.toLowerCase().includes(q)
    );
  }

  return list;
}

export function generateRlsRemediationSql(): string {
  const gaps = truthMirrorData.observed_review_items.public_tables_rls_enabled_but_no_policies || [];
  if (gaps.length === 0) return '-- No RLS gaps detected in truth mirror.';

  const lines: string[] = [
    '-- ====================================================================',
    '-- EMOFAH BACKEND TRUTH MIRROR: RLS POLICY REMEDIATION SCRIPT',
    '-- Generated from 2026-12-08 Truth Mirror & Matrix Audit',
    '-- Resolves: 27 public tables with RLS enabled but 0 policies defined',
    '-- ====================================================================',
    '',
  ];

  gaps.forEach((table) => {
    lines.push(`-- Table: public.${table}`);
    lines.push(
      `CREATE POLICY "staff_read_access_${table}" ON public.${table} FOR SELECT TO authenticated USING (true);`
    );
    lines.push(
      `CREATE POLICY "staff_write_access_${table}" ON public.${table} FOR ALL TO authenticated USING (true) WITH CHECK (true);`
    );
    lines.push('');
  });

  return lines.join('\n');
}

export function generateSearchPathRemediationSql(): string {
  const routines = truthMirrorData.derived_matrices.security_definer_without_routine_search_path || [];
  if (routines.length === 0) return '-- No security definer search_path gaps detected.';

  const lines: string[] = [
    '-- ====================================================================',
    '-- EMOFAH BACKEND TRUTH MIRROR: SECURITY DEFINER SEARCH_PATH HARDENING',
    '-- Generated from 2026-12-08 Truth Mirror & Matrix Audit',
    '-- Hardens: 32 SECURITY DEFINER functions without explicit routine search path',
    '-- Prevents: Search path injection / elevation of privilege',
    '-- ====================================================================',
    '',
  ];

  routines.forEach((r) => {
    // Find matching function from public_functions to get arg types
    const match = truthMirrorData.public_functions.find(
      (f) => f.name === r.routine_name && f.schema === r.schema_name
    );
    const args = match ? match.args : '';
    lines.push(`-- Routine: ${r.schema_name}.${r.routine_name}`);
    lines.push(
      `ALTER FUNCTION ${r.schema_name}.${r.routine_name}(${args}) SET search_path = public, pg_temp;`
    );
  });

  return lines.join('\n');
}

export function generateFkMismatchRemediationSql(): string {
  const mismatches = truthMirrorData.derived_matrices.foreign_key_type_differences || [];
  if (mismatches.length === 0) return '-- No foreign key type mismatches detected.';

  const lines: string[] = [
    '-- ====================================================================',
    '-- EMOFAH BACKEND TRUTH MIRROR: FOREIGN KEY TYPE MISMATCH RESOLUTION',
    '-- Generated from 2026-12-08 Truth Mirror & Matrix Audit',
    '-- Aligns: Source integer columns with Target bigint PK columns',
    '-- Eliminates: Join casting overhead and potential integer overflow',
    '-- ====================================================================',
    '',
  ];

  mismatches.forEach((m) => {
    lines.push(`-- FK: ${m.foreign_key_name} on ${m.source_table}.${m.source_column}`);
    lines.push(`-- Target: ${m.target_table}.${m.target_column} (${m.target_type})`);
    lines.push(
      `ALTER TABLE ${m.source_schema}.${m.source_table} ALTER COLUMN ${m.source_column} TYPE ${m.target_type};`
    );
    lines.push('');
  });

  return lines.join('\n');
}

export interface VerificationResult {
  id: string;
  name: string;
  type: string;
  foundInMirror: boolean;
  truthDetails?: {
    kind?: string;
    columnsCount?: number;
    rlsStatus?: string;
    securityMode?: string;
    returnType?: string;
    args?: string;
    policies?: string[];
  };
}

export function crossCheckItem(id: string, name: string, type: 'TABLE' | 'RPC' | 'STORAGE'): VerificationResult {
  const clean = name.replace(/^public\./, '');

  if (type === 'TABLE') {
    const rel = truthMirrorData.derived_matrices.public_relation_rls_matrix.find(
      (r) => r.name === `public.${clean}` || r.name === clean
    );
    const cols = truthMirrorData.public_columns_by_table[clean];

    if (rel || cols) {
      return {
        id,
        name,
        type,
        foundInMirror: true,
        truthDetails: {
          kind: rel?.kind || 'table',
          columnsCount: cols?.length || 0,
          rlsStatus: rel?.rls_enabled ? `RLS Enabled (${rel.policy_count} policies)` : 'RLS Disabled',
          policies: rel?.policy_names || [],
        },
      };
    }
  } else if (type === 'RPC') {
    const fn = truthMirrorData.public_functions.find((f) => f.name === clean);
    if (fn) {
      return {
        id,
        name,
        type,
        foundInMirror: true,
        truthDetails: {
          securityMode: fn.security_mode,
          returnType: fn.return_type,
          args: fn.args || 'no arguments',
        },
      };
    }
  } else if (type === 'STORAGE') {
    const bucket = truthMirrorData.storage_buckets.find((b) => b.id === clean || b.name === clean);
    if (bucket) {
      return {
        id,
        name,
        type,
        foundInMirror: true,
        truthDetails: {
          kind: bucket.public ? 'Public Bucket' : 'Private Bucket',
          policies: truthMirrorData.derived_matrices.storage_object_policy_definitions
            .filter((p) => p.using?.includes(bucket.id) || p.with_check?.includes(bucket.id))
            .map((p) => `${p.command}: ${p.policy}`),
        },
      };
    }
  }

  return {
    id,
    name,
    type,
    foundInMirror: false,
  };
}
