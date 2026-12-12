-- ============================================================================
-- EMOFAH DESKTOP POS — SHARED FINANCIAL ARCHITECTURE MIGRATION & RECONCILIATION
-- ============================================================================
-- Target Database: PostgreSQL 17.6 / postgres (Supabase Project: nbmmfdiqywmkjaltezro)
-- Authoritative Schema Baseline: EMOFAH_Complete_Backend_Truth_Mirror_and_Matrix_2026-12-08
-- Purpose:
--   1. Establish public.financial_events as the single canonical shared record
--      for normalized financial events across Desktop, Android, and E-Commerce.
--   2. Preserve public.money_movements as distinct banking/account movement ledger
--      while establishing explicit relational linkage to public.financial_events.
--   3. Add public.financial_events, public.money_movements, public.notifications,
--      and public.financial_event_corrections to supabase_realtime publication
--      with REPLICA IDENTITY FULL and necessary RLS SELECT permissions.
--   4. Deploy bidirectional database triggers bridging public.android_financial_events
--      and public.financial_events so that Android events become instantly visible
--      to Desktop, and Desktop classifications/events are mirrored to Android.
--   5. Support all 5 canonical financial classifications:
--      - Business Income (Product Sale & Service Revenue)
--      - Business Expenditure (Operating Expenses)
--      - Internal Account-to-Account Transfer (Pochi <-> M-Pesa <-> Co-op Bank)
--      - Personal / Non-Business (Zero business impact)
--      - Pending Manual Classification (Awaiting review)
--   6. Enforce that internal transfers never alter business income or expense totals.
--   7. Harden all SECURITY DEFINER routines with SET search_path = public, auth, pg_temp.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CANONICAL SHARED FINANCIAL EVENTS TABLE VERIFICATION & ENHANCEMENTS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.financial_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel TEXT NOT NULL, -- 'MPESA_SMS', 'POCHI_LA_BIASHARA', 'BANK_TRANSFER', 'CASH', 'PAYBILL', 'BUY_GOODS'
    direction TEXT NOT NULL, -- 'INFLOW', 'OUTFLOW', 'TRANSFER'
    external_reference TEXT NOT NULL, -- e.g. M-Pesa transaction code QG...
    amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL DEFAULT 'KES',
    phone_number TEXT,
    counterparty_name TEXT,
    paybill_number TEXT,
    till_number TEXT,
    account_number TEXT,
    raw_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    event_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'matched_sale', 'service', 'expense', 'internal_transfer', 'personal_excluded'
    matched_rule_id UUID,
    claimed_by TEXT,
    claimed_at TIMESTAMPTZ,
    resolved_by TEXT,
    resolved_at TIMESTAMPTZ,
    resolution_notes TEXT,
    resolution_metadata JSONB DEFAULT '{}'::JSONB,
    linked_sale_id BIGINT,
    linked_expense_id UUID,
    linked_service_sale_id UUID,
    linked_transfer_id UUID,
    linked_supplier_invoice_id UUID,
    source TEXT NOT NULL DEFAULT 'DESKTOP', -- 'DESKTOP', 'ANDROID', 'STOREFRONT', 'BANK'
    actor_id TEXT,
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_financial_events_channel_ref UNIQUE (channel, external_reference)
);

-- Ensure auxiliary columns exist on financial_events if table was pre-existing
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'DESKTOP';
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS actor_id TEXT;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS linked_service_sale_id UUID;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS linked_transfer_id UUID;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS claimed_by TEXT;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
ALTER TABLE public.financial_events ADD COLUMN IF NOT EXISTS resolution_metadata JSONB DEFAULT '{}'::JSONB;

CREATE INDEX IF NOT EXISTS idx_financial_events_status_timestamp
    ON public.financial_events (status, event_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_financial_events_external_reference
    ON public.financial_events (external_reference);

CREATE INDEX IF NOT EXISTS idx_financial_events_direction
    ON public.financial_events (direction);

CREATE INDEX IF NOT EXISTS idx_financial_events_channel
    ON public.financial_events (channel);

CREATE INDEX IF NOT EXISTS idx_financial_events_claimed_at
    ON public.financial_events (claimed_by, claimed_at);

-- ----------------------------------------------------------------------------
-- 2. CANONICAL MONEY MOVEMENTS VERIFICATION & LINKAGE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.money_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    movement_reference TEXT NOT NULL UNIQUE,
    movement_type TEXT NOT NULL, -- 'BANK_TRANSFER', 'FLOAT_SWEEP', 'CASH_BANKING', 'PETTY_CASH', 'INTERNAL_TRANSFER'
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'KES',
    account_from_code TEXT, -- e.g. 'POCHI_LA_BIASHARA', 'MPESA_FLOAT', 'COOP_BANK', 'CASH_REGISTER'
    account_to_code TEXT,   -- e.g. 'MPESA_FLOAT', 'COOP_BANK', 'PETTY_CASH'
    description TEXT NOT NULL,
    external_reference TEXT,
    evidence_reference TEXT,
    evidence_name TEXT,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    created_by TEXT NOT NULL,
    created_by_email TEXT,
    approved_by TEXT,
    approved_by_email TEXT,
    decision_reason TEXT,
    approved_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    financial_event_id UUID REFERENCES public.financial_events(id) ON DELETE SET NULL,
    business_location_id TEXT NOT NULL DEFAULT 'EMOFAH-MAIN-STORE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.money_movements ADD COLUMN IF NOT EXISTS financial_event_id UUID REFERENCES public.financial_events(id) ON DELETE SET NULL;
ALTER TABLE public.money_movements ADD COLUMN IF NOT EXISTS business_location_id TEXT NOT NULL DEFAULT 'EMOFAH-MAIN-STORE';

CREATE INDEX IF NOT EXISTS idx_money_movements_fin_event
    ON public.money_movements (financial_event_id);

CREATE INDEX IF NOT EXISTS idx_money_movements_status_created
    ON public.money_movements (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. INTERNAL TRANSFERS TABLE VERIFICATION
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.internal_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_number TEXT NOT NULL UNIQUE,
    transfer_date TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    source_account TEXT NOT NULL,
    destination_account TEXT NOT NULL,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    reference_code TEXT,
    initiated_by TEXT NOT NULL,
    financial_event_id UUID REFERENCES public.financial_events(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.internal_transfers ADD COLUMN IF NOT EXISTS financial_event_id UUID REFERENCES public.financial_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_internal_transfers_event_id
    ON public.internal_transfers (financial_event_id);

CREATE INDEX IF NOT EXISTS idx_internal_transfers_accounts
    ON public.internal_transfers (source_account, destination_account, transfer_date DESC);

-- ----------------------------------------------------------------------------
-- 4. FINANCIAL EVENT CORRECTIONS TABLE VERIFICATION
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.financial_event_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES public.financial_events(id) ON DELETE RESTRICT,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    previous_state JSONB NOT NULL,
    resulting_state JSONB NOT NULL,
    reversed_journal_entry_ids TEXT[] NOT NULL DEFAULT '{}',
    reversal_details JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_financial_event_corrections_event_id
    ON public.financial_event_corrections (event_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. NOTIFICATIONS TABLE VERIFICATION
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'FINANCIAL',
    severity TEXT NOT NULL DEFAULT 'INFO',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    source_type TEXT,
    source_id TEXT,
    actor_user_id UUID,
    recipient_user_id UUID,
    recipient_role_id TEXT,
    status TEXT NOT NULL DEFAULT 'delivered',
    failure_reason TEXT,
    failed_at TIMESTAMPTZ,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ,
    dedupe_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_status_read
    ON public.notifications (is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_dedupe_key
    ON public.notifications (dedupe_key) WHERE dedupe_key IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION MEMBERSHIP & REPLICA IDENTITY
-- ----------------------------------------------------------------------------

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'financial_events'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.financial_events;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'money_movements'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.money_movements;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'financial_event_corrections'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.financial_event_corrections;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.financial_events REPLICA IDENTITY FULL;
ALTER TABLE public.money_movements REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.financial_event_corrections REPLICA IDENTITY FULL;

-- ----------------------------------------------------------------------------
-- 7. SECURITY & ACCESS CONTROL (GRANTS & RLS)
-- ----------------------------------------------------------------------------

GRANT SELECT ON public.financial_events TO anon, authenticated;
GRANT SELECT ON public.money_movements TO anon, authenticated;
GRANT SELECT ON public.notifications TO anon, authenticated;
GRANT SELECT ON public.financial_event_corrections TO anon, authenticated;
GRANT SELECT ON public.internal_transfers TO anon, authenticated;
GRANT SELECT ON public.financial_classification_rules TO anon, authenticated;
GRANT SELECT ON public.business_expenses TO anon, authenticated;

ALTER TABLE public.financial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.money_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_event_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow staff read financial_events" ON public.financial_events;
CREATE POLICY "Allow staff read financial_events"
    ON public.financial_events
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow staff insert financial_events" ON public.financial_events;
CREATE POLICY "Allow staff insert financial_events"
    ON public.financial_events
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow staff update financial_events" ON public.financial_events;
CREATE POLICY "Allow staff update financial_events"
    ON public.financial_events
    FOR UPDATE
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow read money_movements" ON public.money_movements;
CREATE POLICY "Allow read money_movements"
    ON public.money_movements
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow staff read notifications" ON public.notifications;
CREATE POLICY "Allow staff read notifications"
    ON public.notifications
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow staff update notifications read status" ON public.notifications;
CREATE POLICY "Allow staff update notifications read status"
    ON public.notifications
    FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 8. BIDIRECTIONAL BRIDGING TRIGGERS (ANDROID <-> SHARED FINANCIAL EVENTS)
-- ----------------------------------------------------------------------------

-- A. Trigger from android_financial_events -> public.financial_events
CREATE OR REPLACE FUNCTION public.fn_bridge_android_financial_event_to_shared()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
    v_clean_ref TEXT;
    v_mapped_status TEXT;
    v_direction TEXT;
    v_channel TEXT;
BEGIN
    -- Prevent trigger recursion across bidirectional mirrors
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    v_clean_ref := COALESCE(NULLIF(btrim(NEW.reference_code), ''), NULLIF(btrim(NEW.client_event_id), ''), NEW.id::TEXT);
    v_direction := upper(COALESCE(NULLIF(btrim(NEW.direction), ''), 'INFLOW'));
    v_channel := upper(COALESCE(NULLIF(btrim(NEW.channel), ''), NULLIF(btrim(NEW.event_type), ''), 'MPESA_SMS'));

    -- Map Android classification status to canonical shared status
    v_mapped_status := CASE
        WHEN NEW.excludes_from_balance = true THEN 'personal_excluded'
        WHEN upper(NEW.classification_status) IN ('BUSINESS_PRODUCT', 'MATCHED_SALE') THEN 'matched_sale'
        WHEN upper(NEW.classification_status) IN ('BUSINESS_SERVICE', 'SERVICE') THEN 'service'
        WHEN upper(NEW.classification_status) IN ('BUSINESS_EXPENSE', 'EXPENSE') THEN 'expense'
        WHEN upper(NEW.classification_status) IN ('INTERNAL_TRANSFER', 'TRANSFER') THEN 'internal_transfer'
        WHEN upper(NEW.classification_status) IN ('NON_BUSINESS', 'PERSONAL_EXCLUDED') THEN 'personal_excluded'
        ELSE 'pending'
    END;

    INSERT INTO public.financial_events (
        id,
        channel,
        direction,
        external_reference,
        amount,
        currency,
        phone_number,
        counterparty_name,
        raw_payload,
        event_timestamp,
        status,
        linked_sale_id,
        linked_service_sale_id,
        source,
        actor_id,
        device_id,
        resolved_by,
        resolved_at,
        resolution_notes,
        created_at,
        updated_at
    ) VALUES (
        NEW.id,
        v_channel,
        v_direction,
        v_clean_ref,
        NEW.amount,
        COALESCE(NEW.currency, 'KES'),
        NEW.counterparty_account,
        NEW.counterparty,
        jsonb_build_object(
            'source', NEW.source,
            'client_event_id', NEW.client_event_id,
            'device_id', NEW.device_id,
            'raw_evidence', NEW.raw_evidence,
            'notes', NEW.notes,
            'occurred_text', NEW.occurred_text
        ),
        NEW.occurred_at,
        v_mapped_status,
        NEW.linked_sale_id,
        NEW.linked_service_id,
        COALESCE(NEW.source, 'ANDROID'),
        NEW.actor_id,
        NEW.device_id,
        NEW.classified_by,
        NEW.classified_at,
        NEW.classification_note,
        NEW.created_at,
        COALESCE(NEW.updated_at, NEW.created_at)
    )
    ON CONFLICT (channel, external_reference) DO UPDATE SET
        status = CASE
            WHEN public.financial_events.status <> 'pending' AND EXCLUDED.status = 'pending'
                THEN public.financial_events.status
            ELSE EXCLUDED.status
        END,
        amount = EXCLUDED.amount,
        direction = EXCLUDED.direction,
        counterparty_name = COALESCE(EXCLUDED.counterparty_name, public.financial_events.counterparty_name),
        phone_number = COALESCE(EXCLUDED.phone_number, public.financial_events.phone_number),
        linked_sale_id = COALESCE(EXCLUDED.linked_sale_id, public.financial_events.linked_sale_id),
        linked_service_sale_id = COALESCE(EXCLUDED.linked_service_sale_id, public.financial_events.linked_service_sale_id),
        resolved_by = COALESCE(EXCLUDED.resolved_by, public.financial_events.resolved_by),
        resolved_at = COALESCE(EXCLUDED.resolved_at, public.financial_events.resolved_at),
        resolution_notes = COALESCE(EXCLUDED.resolution_notes, public.financial_events.resolution_notes),
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_bridge_android_financial_event_to_shared ON public.android_financial_events;
CREATE TRIGGER trg_bridge_android_financial_event_to_shared
    AFTER INSERT OR UPDATE ON public.android_financial_events
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_bridge_android_financial_event_to_shared();

-- B. Trigger from public.financial_events -> android_financial_events
CREATE OR REPLACE FUNCTION public.fn_bridge_shared_financial_event_to_android()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
    v_android_status TEXT;
    v_excludes BOOLEAN;
BEGIN
    -- Prevent trigger recursion across bidirectional mirrors
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    -- Only mirror if android_financial_events table exists
    IF to_regclass('public.android_financial_events') IS NULL THEN
        RETURN NEW;
    END IF;

    v_excludes := (NEW.status = 'personal_excluded');
    v_android_status := CASE
        WHEN NEW.status = 'matched_sale' THEN 'BUSINESS_PRODUCT'
        WHEN NEW.status = 'service' THEN 'BUSINESS_SERVICE'
        WHEN NEW.status = 'expense' THEN 'BUSINESS_EXPENSE'
        WHEN NEW.status = 'internal_transfer' THEN 'INTERNAL_TRANSFER'
        WHEN NEW.status = 'personal_excluded' THEN 'NON_BUSINESS'
        ELSE 'PENDING_CLASSIFICATION'
    END;

    INSERT INTO public.android_financial_events (
        id,
        event_type,
        amount,
        category,
        reference_code,
        source,
        actor_id,
        device_id,
        notes,
        occurred_at,
        created_at,
        updated_at,
        direction,
        channel,
        currency,
        counterparty,
        counterparty_account,
        classification_status,
        linked_sale_id,
        linked_service_id,
        classification_note,
        classified_at,
        classified_by,
        excludes_from_balance
    ) VALUES (
        NEW.id,
        NEW.channel,
        NEW.amount,
        CASE WHEN NEW.direction = 'OUTFLOW' THEN 'OUTFLOW' ELSE 'INFLOW' END,
        NEW.external_reference,
        COALESCE(NEW.source, 'DESKTOP'),
        NEW.actor_id,
        NEW.device_id,
        NEW.resolution_notes,
        NEW.event_timestamp,
        NEW.created_at,
        NEW.updated_at,
        NEW.direction,
        NEW.channel,
        NEW.currency,
        NEW.counterparty_name,
        NEW.phone_number,
        v_android_status,
        NEW.linked_sale_id,
        NEW.linked_service_sale_id,
        NEW.resolution_notes,
        NEW.resolved_at,
        NEW.resolved_by,
        v_excludes
    )
    ON CONFLICT (id) DO UPDATE SET
        classification_status = EXCLUDED.classification_status,
        excludes_from_balance = EXCLUDED.excludes_from_balance,
        linked_sale_id = COALESCE(EXCLUDED.linked_sale_id, public.android_financial_events.linked_sale_id),
        linked_service_id = COALESCE(EXCLUDED.linked_service_id, public.android_financial_events.linked_service_id),
        classification_note = COALESCE(EXCLUDED.classification_note, public.android_financial_events.classification_note),
        classified_at = COALESCE(EXCLUDED.classified_at, public.android_financial_events.classified_at),
        classified_by = COALESCE(EXCLUDED.classified_by, public.android_financial_events.classified_by),
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_bridge_shared_financial_event_to_android ON public.financial_events;
CREATE TRIGGER trg_bridge_shared_financial_event_to_android
    AFTER INSERT OR UPDATE ON public.financial_events
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_bridge_shared_financial_event_to_android();

-- ----------------------------------------------------------------------------
-- 9. CANONICAL RESOLVE FINANCIAL EVENT RPC (EXPENSES, TRANSFERS, SALES, SERVICES)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.resolve_financial_event(
    p_event_id UUID,
    p_resolver_id TEXT,
    p_resolution_type TEXT,
    p_details JSONB,
    p_save_as_rule BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
    v_event public.financial_events%ROWTYPE;
    v_new_status TEXT;
    v_resolution_type TEXT;
    v_expense_id UUID;
    v_transfer_id UUID;
    v_service_sale_id UUID;
    v_sale_id BIGINT;
    v_rule_id UUID;
    v_id_type TEXT;
    v_id_value TEXT;
    v_rule_classification TEXT;
    v_transaction_number TEXT;
    v_category TEXT;
    v_payee TEXT;
    v_desc TEXT;
BEGIN
    SELECT * INTO v_event
    FROM public.financial_events
    WHERE id = p_event_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Financial event not found.');
    END IF;

    IF v_event.status NOT IN ('pending', 'PENDING_CLASSIFICATION') THEN
        RETURN jsonb_build_object(
            'success', false,
            'status', v_event.status,
            'message', 'Financial event has already been classified as ' || v_event.status
        );
    END IF;

    v_resolution_type := lower(btrim(p_resolution_type));

    -- 1. Matched Sale (Product Income)
    IF v_resolution_type IN ('matched_sale', 'product', 'business_product') THEN
        v_sale_id := NULLIF(p_details->>'sale_id', '')::BIGINT;
        IF v_sale_id IS NULL THEN
            v_sale_id := NULLIF(p_details->>'linked_sale_id', '')::BIGINT;
        END IF;

        IF v_sale_id IS NULL AND (p_details->>'product_id') IS NOT NULL THEN
            -- Record automatic sale if product details provided
            INSERT INTO public.sales (
                product_id,
                qty_sold,
                total_price,
                payment_method
            ) VALUES (
                (p_details->>'product_id')::BIGINT,
                COALESCE((p_details->>'quantity')::INTEGER, 1),
                v_event.amount,
                'MPESA'
            ) RETURNING id INTO v_sale_id;
        END IF;

        v_new_status := 'matched_sale';

    -- 2. Service Revenue (Service Income)
    ELSIF v_resolution_type IN ('service', 'business_service') THEN
        v_new_status := 'service';
        v_service_sale_id := NULLIF(p_details->>'service_id', '')::UUID;

    -- 3. Business Expenditure (Operating Expense)
    ELSIF v_resolution_type IN ('expense', 'business_expense') THEN
        v_category := COALESCE(NULLIF(btrim(p_details->>'category'), ''), 'General Operating Expense');
        v_payee := COALESCE(NULLIF(btrim(p_details->>'payee_name'), ''), NULLIF(btrim(v_event.counterparty_name), ''), 'Vendor');
        v_desc := COALESCE(NULLIF(btrim(p_details->>'description'), ''), NULLIF(btrim(p_details->>'notes'), ''), 'Business expense via ' || v_event.channel);
        v_transaction_number := 'EXP-' || to_char(v_event.event_timestamp, 'YYYYMMDD') || '-' || substring(replace(v_event.id::TEXT, '-', ''), 1, 8);

        INSERT INTO public.business_expenses (
            expense_number,
            expense_date,
            category,
            subcategory,
            amount,
            payment_method,
            payee_name,
            payee_account,
            description,
            financial_event_id,
            status,
            created_by
        ) VALUES (
            v_transaction_number,
            v_event.event_timestamp,
            v_category,
            p_details->>'subcategory',
            v_event.amount,
            COALESCE(p_details->>'payment_method', 'MPESA'),
            v_payee,
            v_event.phone_number,
            v_desc,
            v_event.id,
            'approved',
            p_resolver_id
        ) RETURNING id INTO v_expense_id;

        v_new_status := 'expense';

    -- 4. Internal Transfer (Account-to-Account Liquidity)
    ELSIF v_resolution_type IN ('internal_transfer', 'transfer') THEN
        IF NULLIF(btrim(p_details->>'source_account'), '') IS NULL
           OR NULLIF(btrim(p_details->>'destination_account'), '') IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'message', 'Source and destination accounts are mandatory for an internal liquidity transfer.'
            );
        END IF;

        IF btrim(p_details->>'source_account') = btrim(p_details->>'destination_account') THEN
            RETURN jsonb_build_object(
                'success', false,
                'message', 'Transfer requires distinct source and destination accounts (e.g. Pochi -> M-Pesa or M-Pesa -> Co-op).'
            );
        END IF;

        v_transaction_number := 'TRF-' || to_char(v_event.event_timestamp, 'YYYYMMDD') || '-' || substring(replace(v_event.id::TEXT, '-', ''), 1, 8);

        INSERT INTO public.internal_transfers (
            transfer_number,
            transfer_date,
            source_account,
            destination_account,
            amount,
            reference_code,
            financial_event_id,
            initiated_by,
            notes
        ) VALUES (
            v_transaction_number,
            v_event.event_timestamp,
            btrim(p_details->>'source_account'),
            btrim(p_details->>'destination_account'),
            v_event.amount,
            v_event.external_reference,
            v_event.id,
            p_resolver_id,
            COALESCE(p_details->>'notes', p_details->>'reason')
        ) RETURNING id INTO v_transfer_id;

        -- Create linked record in money_movements
        INSERT INTO public.money_movements (
            movement_reference,
            movement_type,
            amount,
            currency,
            account_from_code,
            account_to_code,
            description,
            external_reference,
            status,
            created_by,
            financial_event_id,
            approved_by,
            approved_at
        ) VALUES (
            v_transaction_number,
            'INTERNAL_TRANSFER',
            v_event.amount,
            v_event.currency,
            btrim(p_details->>'source_account'),
            btrim(p_details->>'destination_account'),
            'Internal liquidity transfer: ' || btrim(p_details->>'source_account') || ' -> ' || btrim(p_details->>'destination_account'),
            v_event.external_reference,
            'approved',
            p_resolver_id,
            v_event.id,
            p_resolver_id,
            timezone('utc'::text, now())
        );

        v_new_status := 'internal_transfer';

    -- 5. Personal / Non-Business
    ELSIF v_resolution_type IN ('personal_excluded', 'non_business') THEN
        v_new_status := 'personal_excluded';

    ELSE
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Unsupported financial classification type: ' || p_resolution_type
        );
    END IF;

    -- Update canonical financial event record
    UPDATE public.financial_events
    SET status = v_new_status,
        resolved_by = p_resolver_id,
        resolved_at = timezone('utc'::text, now()),
        resolution_notes = COALESCE(p_details->>'notes', p_details->>'reason'),
        resolution_metadata = COALESCE(p_details, '{}'::JSONB),
        linked_sale_id = COALESCE(v_sale_id, linked_sale_id),
        linked_expense_id = COALESCE(v_expense_id, linked_expense_id),
        linked_service_sale_id = COALESCE(v_service_sale_id, linked_service_sale_id),
        linked_transfer_id = COALESCE(v_transfer_id, linked_transfer_id),
        claimed_by = NULL,
        claimed_at = NULL,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_event_id;

    -- Dispatch notification for classified financial event
    PERFORM public.dispatch_notification(
        p_event_type => 'FINANCIAL_EVENT_CLASSIFIED',
        p_title => 'Transaction Classified: ' || v_event.external_reference,
        p_body => 'Classified as ' || v_new_status || ' (Ksh ' || v_event.amount::TEXT || ') by ' || p_resolver_id,
        p_payload => jsonb_build_object(
            'event_id', p_event_id,
            'status', v_new_status,
            'amount', v_event.amount,
            'reference', v_event.external_reference
        ),
        p_severity => 'INFO',
        p_category => 'FINANCIAL',
        p_dedupe_key => 'notif-cls-' || p_event_id::TEXT || '-' || v_new_status
    );

    RETURN jsonb_build_object(
        'success', true,
        'status', v_new_status,
        'event_id', p_event_id,
        'sale_id', v_sale_id,
        'expense_id', v_expense_id,
        'transfer_id', v_transfer_id
    );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 10. NOTIFICATION DISPATCHER ROUTINE WITH STRICT IDEMPOTENCY
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.dispatch_notification(
    p_event_type TEXT,
    p_title TEXT DEFAULT NULL,
    p_body TEXT DEFAULT NULL,
    p_payload JSONB DEFAULT '{}'::JSONB,
    p_severity TEXT DEFAULT 'INFO',
    p_category TEXT DEFAULT 'FINANCIAL',
    p_source_type TEXT DEFAULT NULL,
    p_source_id TEXT DEFAULT NULL,
    p_target_roles TEXT[] DEFAULT NULL,
    p_target_user_ids UUID[] DEFAULT NULL,
    p_dedupe_key TEXT DEFAULT NULL,
    p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
    v_notif_id UUID;
    v_clean_dedupe TEXT;
BEGIN
    v_clean_dedupe := NULLIF(btrim(p_dedupe_key), '');

    IF v_clean_dedupe IS NOT NULL THEN
        SELECT id INTO v_notif_id
        FROM public.notifications
        WHERE dedupe_key = v_clean_dedupe
        LIMIT 1;

        IF v_notif_id IS NOT NULL THEN
            RETURN jsonb_build_object(
                'success', true,
                'is_duplicate', true,
                'notification_id', v_notif_id,
                'message', 'Notification already dispatched.'
            );
        END IF;
    END IF;

    INSERT INTO public.notifications (
        event_type,
        category,
        severity,
        title,
        body,
        payload,
        source_type,
        source_id,
        actor_user_id,
        dedupe_key,
        status,
        is_read
    ) VALUES (
        p_event_type,
        COALESCE(p_category, 'FINANCIAL'),
        COALESCE(p_severity, 'INFO'),
        COALESCE(p_title, 'Financial Alert'),
        COALESCE(p_body, 'A financial transaction requires your attention.'),
        COALESCE(p_payload, '{}'::JSONB),
        p_source_type,
        p_source_id,
        p_actor_user_id,
        v_clean_dedupe,
        'delivered',
        false
    )
    RETURNING id INTO v_notif_id;

    RETURN jsonb_build_object(
        'success', true,
        'is_duplicate', false,
        'notification_id', v_notif_id
    );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 11. ATOMIC FINANCIAL SUMMARY RPC EXCLUDING INTERNAL TRANSFERS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_shared_financial_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
    v_product_net NUMERIC(14,2) := 0;
    v_product_count INT := 0;
    v_service_net NUMERIC(14,2) := 0;
    v_service_count INT := 0;
    v_expense_net NUMERIC(14,2) := 0;
    v_expense_count INT := 0;
    v_transfer_volume NUMERIC(14,2) := 0;
    v_transfer_count INT := 0;
    v_pending_amount NUMERIC(14,2) := 0;
    v_pending_count INT := 0;
    v_non_business_amount NUMERIC(14,2) := 0;
    v_non_business_count INT := 0;
    v_business_balance NUMERIC(14,2) := 0;
BEGIN
    -- Business Product Income
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_product_net, v_product_count
    FROM public.financial_events
    WHERE status IN ('matched_sale', 'BUSINESS_PRODUCT');

    -- Business Service Income
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_service_net, v_service_count
    FROM public.financial_events
    WHERE status IN ('service', 'BUSINESS_SERVICE');

    -- Business Expenditure (Operating Expenses)
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_expense_net, v_expense_count
    FROM public.financial_events
    WHERE status IN ('expense', 'BUSINESS_EXPENSE');

    -- Internal Liquidity Transfers (EXCLUDED FROM NET INCOME & EXPENDITURE)
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_transfer_volume, v_transfer_count
    FROM public.financial_events
    WHERE status IN ('internal_transfer', 'INTERNAL_TRANSFER');

    -- Pending Classification
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_pending_amount, v_pending_count
    FROM public.financial_events
    WHERE status IN ('pending', 'PENDING_CLASSIFICATION');

    -- Non-Business / Personal
    SELECT COALESCE(sum(amount), 0), count(*)
    INTO v_non_business_amount, v_non_business_count
    FROM public.financial_events
    WHERE status IN ('personal_excluded', 'NON_BUSINESS');

    -- Net Business Balance = Product Income + Service Income - Business Expense
    v_business_balance := (v_product_net + v_service_net) - v_expense_net;

    RETURN jsonb_build_object(
        'business_balance', v_business_balance,
        'business_product_net', v_product_net,
        'business_product_count', v_product_count,
        'business_service_net', v_service_net,
        'business_service_count', v_service_count,
        'business_expense_net', v_expense_net,
        'business_expense_count', v_expense_count,
        'internal_transfer_volume', v_transfer_volume,
        'internal_transfer_count', v_transfer_count,
        'pending_count', v_pending_count,
        'pending_excluded_amount', v_pending_amount,
        'non_business_count', v_non_business_count,
        'non_business_excluded_amount', v_non_business_amount
    );
END;
$function$;
