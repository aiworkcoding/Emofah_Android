import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVICE_OPERATION_OPTIONS } from '../financialBalance.ts';

const migrationSql = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261122_shared_transaction_classification.sql'),
  'utf8'
);
const completeSetupSql = readFileSync(
  resolve(process.cwd(), 'supabase/COMPLETE_EMOFAH_BACKEND_SETUP.sql'),
  'utf8'
);

const ALL_EXPECTED_SERVICE_CODES = [
  'PRINTING',
  'PHOTOCOPYING',
  'PHOTOCOPY_BW',
  'PHOTOCOPY_COLOUR',
  'SCANNING',
  'INTERNET_BROWSING',
  'EGOV_ASSISTANCE',
  'EGOV',
  'P3_FORM',
  'ABSTRACT',
  'LAMINATION_BINDING',
  'DOCUMENT_TYPING',
  'OTHER',
  'OTHER_SERVICE',
];

describe('Supabase shared transaction classification SQL integrity', () => {
  it('does not reference the non-existent android_service_idempotency relation', () => {
    assert.equal(migrationSql.includes('android_service_idempotency'), false);
    assert.equal(completeSetupSql.includes('android_service_idempotency'), false);
  });

  it('adds discount_amount before referencing it in RPCs and drops the 14-arg overload', () => {
    for (const sql of [migrationSql, completeSetupSql]) {
      assert.match(sql, /ADD COLUMN IF NOT EXISTS discount_amount numeric NOT NULL DEFAULT 0/);
      assert.match(sql, /DROP FUNCTION IF EXISTS public\.record_android_service_operation\(/);
    }
  });

  it('supports every Desktop and Android service_type code in both constraint and RPCs', () => {
    for (const option of SERVICE_OPERATION_OPTIONS) {
      assert.ok(ALL_EXPECTED_SERVICE_CODES.includes(option.code), `Missing option ${option.code}`);
    }
    for (const code of ALL_EXPECTED_SERVICE_CODES) {
      assert.ok(
        migrationSql.includes(`'${code}'`),
        `20261122 migration missing service code ${code}`
      );
      assert.ok(
        completeSetupSql.includes(`'${code}'`),
        `COMPLETE_EMOFAH_BACKEND_SETUP.sql missing service code ${code}`
      );
    }
  });

  it('provides required idempotency_key when inserting into android_service_operations', () => {
    for (const sql of [migrationSql, completeSetupSql]) {
      assert.match(
        sql,
        /INSERT INTO public\.android_service_operations\s*\(\s*client_service_id,\s*idempotency_key,/
      );
    }
  });

  it('includes all shared classification RPCs in the all-in-one setup script', () => {
    for (const fnName of [
      'record_android_financial_event',
      'get_financial_transactions',
      'classify_financial_transaction_as_product',
      'classify_financial_transaction_as_service',
      'classify_financial_transaction_as_non_business',
    ]) {
      assert.ok(completeSetupSql.includes(fnName), `Missing ${fnName} in COMPLETE_EMOFAH_BACKEND_SETUP.sql`);
    }
  });
});
