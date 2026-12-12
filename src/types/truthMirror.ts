export interface PublicRelationItem {
  name: string;
  kind: 'table' | 'view' | 'partitioned table' | string;
  rls_enabled: boolean;
  rls_forced: boolean;
  policy_count: number;
  policy_names: string[];
  present_in_earlier_catalog: boolean;
}

export interface PublicColumnItem {
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
  pos: number;
}

export interface PublicFunctionItem {
  name: string;
  schema: string;
  args: string;
  return_type: string;
  security_mode: string;
  security_definer: boolean;
  volatility: string;
  language: string;
  comment: string;
}

export interface FkMismatchItem {
  foreign_key_name: string;
  source_schema: string;
  source_table: string;
  source_column: string;
  source_type: string;
  target_schema: string;
  target_table: string;
  target_column: string;
  target_type: string;
  comparison_result: string;
  foreign_key_definition: string;
}

export interface SecurityDefinerRoutine {
  schema_name: string;
  routine_name: string;
  security_type: string;
  has_routine_search_path: boolean;
  configured_search_path: string | null;
}

export interface StorageBucket {
  id: string;
  name: string;
  public: boolean;
  file_size_limit: number | null;
  allowed_mime_types: string[] | null;
  created_at: string;
}

export interface StoragePolicyDefinition {
  policy: string;
  roles: string[];
  command: string;
  using: string | null;
  with_check: string | null;
  permissive: boolean;
}

export interface PublicViewSecurity {
  schema_name: string;
  view_name: string;
  security_barrier: boolean;
  security_invoker: boolean;
}

export interface TruthMirrorBundle {
  bundle_name: string;
  bundle_version: string;
  snapshot_date: string;
  bundle_generated_at_utc: string;
  purpose: string;
  raw_asset_path: string;
  database_identity: {
    postgres_version?: string;
    database_name?: string;
    timezone?: string;
    search_path?: string;
    executing_user?: string;
    report_generated_at?: string;
  };
  extensions: Array<{
    extension_name: string;
    installed_version: string;
    schema_name: string;
  }>;
  inventory_counts: {
    schemas?: number;
    relations_in_earlier_core_catalog?: number;
    relation_type_counts?: Record<string, number>;
    relation_schema_counts?: Record<string, number>;
    public_relation_type_counts?: Record<string, number>;
    sequences?: number;
    columns?: number;
    constraints?: number;
    indexes?: number;
    triggers?: number;
    routines?: number;
    custom_types?: number;
    rls_policies?: number;
    roles?: number;
  };
  derived_matrices: {
    public_relation_rls_matrix: PublicRelationItem[];
    public_rls_no_policy_grant_matrix: Array<{
      name: string;
      kind: string;
      rls_enabled: boolean;
      policy_count: number;
    }>;
    security_definer_without_routine_search_path: SecurityDefinerRoutine[];
    foreign_key_type_differences: FkMismatchItem[];
    storage_object_policy_definitions: StoragePolicyDefinition[];
    public_view_security_matrix: PublicViewSecurity[];
    effective_table_privilege_summary: Array<{
      role_name: string;
      tables_with_select: number;
      tables_with_insert: number;
      tables_with_update: number;
      tables_with_delete: number;
    }>;
    effective_function_execute_summary: Array<{
      role_name: string;
      functions_with_execute: number;
    }>;
    view_dependency_edges: Array<{
      view_schema: string;
      view_name: string;
      source_schema: string;
      source_name: string;
    }>;
    sequences_by_schema: Record<string, number>;
  };
  observed_review_items: {
    public_tables_rls_enabled_but_no_policies?: string[];
    public_tables_rls_disabled?: string[];
    public_rls_tables_without_policy_count?: number;
    total_fk_type_mismatch_rows?: number;
    fk_type_mismatch_rows?: FkMismatchItem[];
    storage_bucket_count?: number;
    storage_object_statistics_rows?: Array<{
      bucket_id: string;
      object_count: number;
      total_reported_object_bytes: number;
      latest_object_created_at: string;
    }>;
  };
  reconciliation_summary: {
    limitations: string[];
    exact_object_set_reconciliation: Record<string, unknown>;
    scope_and_count_reconciliation: Record<string, unknown>;
  };
  storage_buckets: StorageBucket[];
  storage_object_statistics: Array<{
    bucket_id: string;
    object_count: number;
    total_reported_object_bytes: number;
  }>;
  public_columns_by_table: Record<string, PublicColumnItem[]>;
  public_functions: PublicFunctionItem[];
  follow_up_snapshot_summary: {
    source_file?: string;
    row_count?: number;
    section_counts?: Record<string, number>;
    generated_at_utc?: string;
    execution_context?: Record<string, unknown>;
  };
}
