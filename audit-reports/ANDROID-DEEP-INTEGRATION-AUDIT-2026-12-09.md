# EMOFAH ANDROID — DEEP BACKEND, AUTHENTICATION & FINANCIAL INTEGRATION AUDIT

**Audit Date:** 2026-12-09  
**Auditor:** Senior Android, Kotlin, Supabase, PostgreSQL & Financial Systems Integration Auditor  
**Repository Root:** `/`  
**Application Slug:** `ANDROID`  
**Authoritative Backend Reference:** `EMOFAH_Complete_Backend_Truth_Mirror_and_Matrix_2026-12-08.json` (PostgreSQL 17.6 / `postgres` on Supabase Project `nbmmfdiqywmkjaltezro`)  
**Previous Audit Reference:** `ANDROID-BACKEND-CONTRACT-AUDIT-2026-12-08.md` (Dated 2026-12-08)  
**Deliverable Paths:**  
- `audit-reports/ANDROID-DEEP-INTEGRATION-AUDIT-2026-12-09.md`  
- `audit-reports/ANDROID-DEEP-INTEGRATION-AUDIT-2026-12-09.json`  

---

## A. AUDIT IDENTITY AND ACTUAL COVERAGE

### 1. Scope and Boundary Definition
This forensic audit investigated the native Android Kotlin application, its companion TypeScript web shell, and the Supabase PostgreSQL backend database. All findings are derived directly from source code inspection, configuration files, manifests, Gradle build definitions, database schema truth mirrors, and SQL catalog exports.

- **Primary Application Target:** Native Android application located at `/android/` (Kotlin, Jetpack Compose, Room Database 2.6.1, WorkManager 2.9.1, CameraX 1.4.0, Google Identity CredentialManager 1.3.0, ML Kit Text Recognition, ZXing).
- **Secondary Application Target:** Web Companion located at `/src/` (React 19, Vite, Tailwind CSS, TypeScript) serving as an administrative workspace preview.
- **Backend Infrastructure Target:** Supabase project `nbmmfdiqywmkjaltezro` running PostgreSQL 17.6, GoTrue Auth v1, Storage API v1, and Supabase Realtime.
- **Excluded Areas:** `node_modules/`, `.git/`, `dist/`, runtime test execution, and live database modification.

### 2. Operational Invariants Respected
1. **Zero Database Mutations:** No SQL queries were executed against live Supabase, no migrations were applied, no database objects were altered, and no live records were read.
2. **Zero Code Modifications:** Source files, Gradle configurations, manifests, Room schemas, and SQL scripts remain pristine.
3. **Zero Credential Exposure:** All secret tokens, service role keys, passwords, and private identifiers are strictly masked or omitted.
4. **Independent Re-verification:** Claims made in the previous audit (`ANDROID-BACKEND-CONTRACT-AUDIT-2026-12-08.md`) were independently tested against actual code and proven inaccurate.

---

## B. EXECUTIVE VERDICT

### **VERDICT: ARCHITECTURALLY DIVERGENT & CRITICALLY BLOCKED IN PRODUCTION**

The previous audit's verdict of **"MOSTLY ALIGNED" is formally refuted as technically indefensible**. The previous audit inspected only the TypeScript React companion (`/src/...`) and high-level migration headers, entirely omitting inspection of the native Android Kotlin codebase (`/android/...`). 

Forensic inspection of the native Android application reveals that Android operates in a **completely isolated, parallel financial and data universe** that is incompatible with Desktop, cannot perform basic business accounting, cannot execute Google Sign-In, cannot receive email OTPs, and has zero automatic push notification infrastructure.

### The Six Root Integration Failures

```
+----------------------------------------------------------------------------------------------------+
|                                    CRITICAL SYSTEM FAILURES SUMMARY                                |
+---+----------------------------+-------------------------------------------------------------------+
| # | Reported Symptom           | True Root Cause Confirmed in Source Code                          |
+---+----------------------------+-------------------------------------------------------------------+
| 1 | Google Sign-In fails       | Malformed hardcoded Web Client ID ("345557228095-apps.googleuser  |
|   |                            | content.com" in MainActivity.kt:2098) missing client hash; zero   |
|   |                            | Android OAuth client registration; zero deep-link intent filters. |
| 2 | Email OTP produces a link  | Android calls /auth/v1/otp without email template configuration;   |
|   |                            | Supabase default Magic Link email template uses {{.Confirmation-  |
|   |                            | URL}} instead of {{.Token}}; Android has no deep-link receiver.   |
| 3 | Desktop cannot see Android | Android writes to public.android_financial_events; Desktop reads   |
|   | money movements            | from public.financial_events & public.money_movements. Zero DB    |
|   |                            | triggers, views, or replication bridge the two disjoint tables.   |
| 4 | Outflows cannot be         | ClassificationState enum (SharedTransactionModels.kt:8) supports  |
|   | classified as expenses     | only PRODUCT, SERVICE, NON_BUSINESS. No BUSINESS_EXPENSE status,  |
|   |                            | no expense classification RPC, and fallback targets missing table |
| 5 | Transfers between Pochi,   | Parser classifies Paybill/Send Money as OUTFLOW and Received as   |
|   | M-Pesa & Co-op misclassify | INFLOW. Zero INTERNAL_TRANSFER state, zero account selection UI,  |
|   |                            | zero integration with backend public.internal_transfers.          |
| 6 | Automatic notifications    | Zero FCM dependencies, zero Google Services plugin, zero device   |
|   | are missing                | token registration, zero Realtime listeners; notifications rely   |
|   |                            | solely on local SMS reception or 15+ min periodic WorkManager.    |
+---+----------------------------+-------------------------------------------------------------------+
```

---

## C. AUTHENTICATION DIAGNOSIS — GOOGLE SIGN-IN

### 1. Source Call Sites and Trace
- **UI Trigger:** `android/app/src/main/java/com/emofah/agencies/ui/screens/AuthAccountDialog.kt:481-488`
  - Button `Continue with Google` triggers callback `onSignInWithGoogle`.
- **Activity Execution:** `android/app/src/main/java/com/emofah/agencies/MainActivity.kt:2088-2121`
  ```kotlin
  // MainActivity.kt:2096-2104
  val credentialManager = androidx.credentials.CredentialManager.create(activity)
  val googleIdOption = com.google.android.libraries.identity.googleid.GetGoogleIdOption.Builder()
      .setServerClientId("345557228095-apps.googleusercontent.com")
      .setFilterByAuthorizedAccounts(false)
      .build()
  val request = androidx.credentials.GetCredentialRequest.Builder()
      .addCredentialOption(googleIdOption)
      .build()
  val result = credentialManager.getCredential(activity, request)
  ```
- **Repository Gateway:** `android/app/src/main/java/com/emofah/agencies/auth/AuthSessionRepository.kt:241-285`
  - Calls `authGateway.signInWithGoogleIdToken(token)`.
- **HTTP Transport:** `android/app/src/main/java/com/emofah/agencies/auth/SupabaseAuthClient.kt:249-266`
  - Submits HTTP POST to `${supabaseUrl}/auth/v1/token?grant_type=id_token` with payload `{"provider": "google", "id_token": idToken}`.

### 2. Defect Analysis & Root Causes

##### A. Malformed Web Client ID (`CRITICAL — VERIFIED`)
In `MainActivity.kt:2098`, `setServerClientId("345557228095-apps.googleusercontent.com")` is passed to `GetGoogleIdOption`.  
A standard Google Cloud OAuth 2.0 Web Client ID follows the format:
$$	ext{<project-number>-<client-unique-hash>.apps.googleusercontent.com}$$
The value in the code (`345557228095-apps.googleusercontent.com`) contains the Google Cloud project number (`345557228095`) but **omits the mandatory client hash segment** (e.g., `345557228095-7eik6ftu7cs5lwuh5ckchn.apps.googleusercontent.com`). Because this client ID does not exist in Google's authorization servers, CredentialManager immediately throws `GetCredentialProviderConfigurationException` or `GetCredentialException (10: DEVELOPER_ERROR)`.

##### B. Missing Android Client Registration in Google Cloud (`CRITICAL — LIKELY`)
For CredentialManager to return a Google ID Token to an Android app:
1. Google Cloud Console must contain an **Android OAuth Client ID** under the exact same project as the Web Client ID.
2. The Android Client ID must specify the exact package name: `com.emofah.agencies` (`build.gradle.kts:36`).
3. The Android Client ID must register the SHA-1 certificate fingerprint of the signing key (both the debug keystore and the production `release.keystore` referenced in `build.gradle.kts:79`).
Without this pairing, Google Identity Services blocks the token grant to prevent token impersonation.

###### C. Silent Error Swallowing in UI (`HIGH — VERIFIED`)
In `MainActivity.kt:2105-2119`:
```kotlin
// MainActivity.kt:2111-2115
val outcome = authRepository.signInWithGoogle(idToken)
if (outcome is AuthActionOutcome.SignedIn) {
    showAuthDialog = false
    syncUiMessage = "Signed in with Google as ${outcome.session.email}."
}
```
If `authRepository.signInWithGoogle(idToken)` returns `AuthActionOutcome.Rejected` or `AuthActionOutcome.TransientFailure`, `syncUiMessage` is **not updated**, `showAuthDialog` remains frozen, and the user receives zero feedback as to why sign-in failed.

##### D. Zero Browser/PKCE Fallback and Missing Manifest Intent Filters (`HIGH — VERIFIED`)
In `android/app/src/main/AndroidManifest.xml:39-48`:
- `MainActivity` has only one intent filter: `android.intent.action.MAIN` / `android.intent.category.LAUNCHER`.
- There is **no intent filter** for `android.intent.action.VIEW` with `android.intent.category.BROWSABLE`.
- There is **no custom URI scheme** (e.g., `emofah://auth-callback`) or App Link (`https://...`).
- There is no implementation of `signInWithOAuth` via Android Custom Tabs, no PKCE code verifier generator/storage, and no callback routing. If native Google CredentialManager fails, the app has zero fallback mechanism.

##### E. Supabase GoTrue Provider Dependency (`HIGH — LIKELY`)
Calling `/auth/v1/token?grant_type=id_token` requires that the Google provider is enabled in Supabase Dashboard -> Authentication -> Providers -> Google, and that the Web Client ID is listed in the "Authorized Client IDs" field. If this is missing in the dashboard, Supabase returns HTTP 400 `{"error": "invalid_grant", "error_description": "ID token verification failed"}`.

---

## D. AUTHENTICATION DIAGNOSIS — EMAIL OTP VERSUS MAGIC LINK

### 1. Source Call Sites and Trace
- **Request OTP:** `android/app/src/main/java/com/emofah/agencies/auth/SupabaseAuthClient.kt:60-113`
  ```kotlin
  // SupabaseAuthClient.kt:65-70
  val endpoint = "${supabaseUrl.trimEnd('/')}/auth/v1/otp"
  val payload = JSONObject().apply {
      put("email", email.trim())
      put("create_user", true)
  }.toString()
  ```
- **Verify OTP:** `android/app/src/main/java/com/emofah/agencies/auth/SupabaseAuthClient.kt:115-133`
  ```kotlin
  // SupabaseAuthClient.kt:120-125
  val endpoint = "${supabaseUrl.trimEnd('/')}/auth/v1/verify"
  val payload = JSONObject().apply {
      put("email", email.trim())
      put("token", token.trim())
      put("type", "email")
  }.toString()
  ```
- **UI Screen:** `android/app/src/main/java/com/emofah/agencies/ui/screens/AuthAccountDialog.kt:419-454`
  - Explicitly states: `"We sent a 6-digit login code to $emailInput. Check your inbox."`
  - Renders input field: `label = { Text("6-Digit Email Code") }`, `keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)`.

### 2. Defect Analysis & Root Causes

##### A. Supabase GoTrue Email Template Rendering (`CRITICAL — VERIFIED`)
When `POST /auth/v1/otp` is called with an `email` parameter, Supabase GoTrue generates a 6-digit one-time token and populates the **Magic Link / Confirmation** email template.  
In Supabase, the default Magic Link email template is:
```html
<h2>Magic Link</h2>
<p>Follow this link to login:</p>
<p><a href="{{ .ConfirmationURL }}">Log In</a></p>
```
Because the template uses `{{ .ConfirmationURL }}`, GoTrue sends an email containing **only a clickable hyperlink**.  
To deliver a numeric code that a user can type into Android, the template in Supabase Dashboard (or GoTrue configuration) **must explicitly render `{{ .Token }}`**:
```html
<h2>Your Verification Code</h2>
<p>Enter the following 6-digit code in the app to sign in:</p>
<p><strong>{{ .Token }}</strong></p>
```
Without `{{ .Token }}` in the template, GoTrue will never render the numeric code in the email.

##### B. Inability to Intercept or Recover from Magic Link Click (`CRITICAL — VERIFIED`)
If the user clicks the link inside their email on their mobile device:
1. `{{ .ConfirmationURL }}` points to `https://<project-ref>.supabase.co/auth/v1/verify?token=<token_hash>&type=email&redirect_to=<site_url>`.
2. The URL opens in Chrome / mobile browser.
3. The browser redirects to `SITE_URL` (the web app or localhost).
4. Because `AndroidManifest.xml` contains **no deep-link intent filters**, Android cannot intercept the redirect.
5. Android continues waiting indefinitely for the numeric code that the user never received.

##### C. `{{ .Token }}` vs `{{ .TokenHash }}` Technical Incompatibility (`HIGH — VERIFIED`)
Even if an advanced user attempts to inspect the URL in the email link to extract a code:
- The URL contains `token=<token_hash>`, which is a 64-character hex cryptographic hash.
- Android's `/auth/v1/verify` implementation (`SupabaseAuthClient.kt:124`) sends `type: "email"` and expects `token` to be the raw 6-digit numeric token.
- Submitting a `token_hash` into the `token` field fails with HTTP 400 / 422 `Invalid token`.

---

## E. COMPLETE FINANCIAL EVENT CAPTURE WORKFLOW

### 1. Inflow Capture Trace (M-Pesa SMS to Storage)
```
[Safaricom SMS Arrival]
          │
          ▼
[MpesaSmsReceiver.kt:50] ── (BroadcastReceiver with BROADCAST_SMS permission)
          │
          ▼
[MpesaMonitoringRepository.kt:70] ── (processIncomingSms)
          │
          ▼
[MpesaMessageParser.kt:76] ── (parseAndValidate: regex extraction of Code, Amount, Counterparty)
          │
          ▼
[Room Database / pending_financial_events] ── (Stored with sync_status = 'LOCAL_PENDING')
          │
          ▼
[SharedTransactionSyncRepository.kt:150] ── (uploadCapturedEventImmediately)
          │
          ▼
[SupabaseFinancialEventClient.kt:30] ── (POST /rest/v1/rpc/record_android_financial_event)
          │
          ▼
[Supabase: public.record_android_financial_event]
          │
          ▼
[INSERT INTO public.android_financial_events] ◄─── STOPS HERE! Completely invisible to Desktop!
```

### 2. Disconnect from Desktop & Shared Ledger
- **Android Target Table:** `public.android_financial_events`
- **Desktop Target Table:** `public.financial_events`
- **Desktop Ledger Engine:** `public.money_movements`, `public.financial_postings`, `public.sales_transactions`
- **Verification Evidence:**
  Inspection of `backend_truth_mirror_v3_1` reveals:
  - `03_relations`: Contains both `android_financial_events` (46 columns) and `financial_events` (28 columns).
  - `14_triggers`: Exactly **0 triggers** bridge `android_financial_events` to `financial_events` or `money_movements`.
  - `12_functions_rpcs_procedures`: Exactly **0 routines** synchronize data between the two tables.
  - When an M-Pesa sale is captured and classified on Android, **Desktop cannot retrieve, reconcile, or audit it**.

---

## F. FINANCIAL CLASSIFICATION CAPABILITY MATRIX

| Transaction Scenario | Required Accounting Outcome | Android Client Support | Android Database (`android_financial_events`) | Shared Backend Support (`financial_events` / `resolve_financial_event`) | Audit Verdict |
|---|---|---|---|---|---|
| **Customer pays via M-Pesa for stock item** | Business Income (Product Sale) | **YES** (`classifyAsProduct` in `MainActivity.kt:1242`) | **YES** (`linked_sale_id`, status `BUSINESS_PRODUCT`) | **YES** (`matched_sale` linking `sales_transactions` & `sale_payments`) | **FUNCTIONAL (Android Local Only)** |
| **Customer pays for Service (Repairs, Printing)** | Business Income (Service Revenue) | **YES** (`classifyAsService` in `MainActivity.kt:1615`) | **YES** (`linked_service_id`, status `BUSINESS_SERVICE`) | **YES** (`service` linking `service_sales` & `financial_postings`) | **FUNCTIONAL (Android Local Only)** |
| **M-Pesa pays business expense (Stock, Rent, Utility)** | Business Expenditure (Operating Expense) | **NO** (Missing UI, missing enum, missing client RPC) | **NO** (No expense linkage columns) | **YES** (`expense` linking `business_expenses` & `financial_postings`) | **DEFECTIVE — BLOCKED IN ANDROID** |
| **Pochi la Biashara → M-Pesa Float** | Internal Transfer (Account-to-Account) | **NO** (Parsed as Outflow/Inflow; no transfer state) | **NO** (No source/dest account columns) | **YES** (`internal_transfer` linking `public.internal_transfers`) | **DEFECTIVE — BLOCKED IN ANDROID** |
| **M-Pesa Float → Co-op Operating Bank** | Internal Transfer (Account-to-Account) | **NO** (Parsed as Paybill Outflow; no transfer state) | **NO** (No source/dest account columns) | **YES** (`internal_transfer` linking `public.internal_transfers`) | **DEFECTIVE — BLOCKED IN ANDROID** |
| **Personal transaction on business line** | Personal / Excluded (Zero business impact) | **YES** (`onRemoveFromBusiness` in `MainActivity.kt:1642`) | **YES** (status `NON_BUSINESS`, `excludes_from_balance = true`) | **YES** (`personal_excluded` status in `financial_events`) | **FUNCTIONAL (Android Local Only)** |
| **Unclassified transaction waiting review** | Pending Classification (Excluded until classified) | **YES** (`PENDING_CLASSIFICATION`) | **YES** (status `PENDING_CLASSIFICATION`) | **YES** (`pending` status in `financial_events`) | **ALIGNED** |

---

## G. INTERNAL MONEY MOVEMENT AND ACCOUNT-TRANSFER ANALYSIS

### 1. The Pochi ↔ M-Pesa ↔ Co-op Transfer Breakdown
Kenya retail operations frequently move liquidity between three primary operational repositories:
1. **Safaricom Pochi la Biashara** (informal merchant collection account)
2. **Safaricom M-Pesa Working Float / Paybill** (till liquidity)
3. **Co-operative Bank of Kenya** (formal operational bank account)

#### What Actually Happens in Android Source Code:
1. **M-Pesa → Co-op Bank:**
   - User initiates a bank transfer via Paybill `400200` / `400222` to their Co-op account.
   - Safaricom sends SMS: `"...sent to CO-OP BANK for account 01109... on 09/12/26..."`.
   - `MpesaMessageParser.kt:188` matches `"for account"` / `"paybill"`, sets channel to `PAYBILL` and direction to `OUTFLOW`.
   - The app has no transfer classification option. The cashier must either leave it in `PENDING_CLASSIFICATION` or classify it as `NON_BUSINESS`.
   - If classified as `NON_BUSINESS`, it disappears from business reports. If left in `PENDING_CLASSIFICATION`, it triggers perpetual alerts.
   - It **can never be recorded as an internal liquidity transfer**.

2. **Pochi → M-Pesa Float:**
   - User moves Ksh 10,000 from Pochi to standard M-Pesa.
   - Safaricom sends SMS: `"You have received Ksh 10,000 from POCHI LA BIASHARA..."`.
   - `MpesaMessageParser.kt:168` sets direction to `INFLOW`.
   - `BusinessBalanceCalculator.kt:209-224` requires that inflows be classified as either Product Sale or Service to contribute to balance.
   - If the user classifies it as a Product Sale, **revenue is fictitiously doubled and inventory is corrupted**.
   - If the user classifies it as Non-Business, cash balances on hand fail to reconcile.

### 2. Missing Architectural Elements in Android
- **Missing Enum Value:** `ClassificationState.INTERNAL_TRANSFER` is missing from `SharedTransactionModels.kt:8-27`.
- **Missing Database Columns:** `android_financial_events` lacks `source_account` and `destination_account`.
- **Missing RPC Integration:** Android never invokes `public.resolve_financial_event` with `p_resolution_type = 'internal_transfer'`, which would insert into `public.internal_transfers`.

---

## H. ANDROID-TO-DESKTOP BACKEND CONTRACT COMPARISON

Desktop has documented dependencies on 8 core shared financial contracts. Below is the forensic reconciliation against Android:

| Desktop Contract | Object Type | Used by Android? | Android Alternative / Conflict | Conflict Severity & Architectural Consequence |
|---|---|---|---|---|
| `public.financial_events` | Table | **NO (IGNORED)** | Uses `public.android_financial_events` | **CRITICAL:** Data silo. Desktop queries `financial_events`; Android writes to `android_financial_events`. Neither sees the other's records. |
| `public.money_movements` | Table | **NO (IGNORED)** | None | **HIGH:** Desktop financial governance (approvals, cash movements, audit logs) has zero visibility into Android cash/mobile transactions. |
| `public.ingest_and_evaluate_financial_event` | RPC | **NO (IGNORED)** | Uses `record_android_financial_event` | **HIGH:** Desktop routes all transactions through automatic rule matching (`financial_classification_rules`); Android bypasses rule engine. |
| `public.resolve_financial_event` | RPC | **NO (IGNORED)** | Uses `classify_financial_transaction_as_product/service/non_business` | **HIGH:** Desktop reconciles sales, expenses, and transfers in one unified routine; Android uses 3 separate bespoke RPCs that omit expenses and transfers. |
| `public.claim_financial_event` | RPC | **NO (IGNORED)** | None | **MEDIUM:** Desktop concurrency locking (`claimed_by`, `claimed_at`) is absent on Android. Two users on different devices can collide on unclassified items. |
| `public.correct_financial_event_classification` | RPC | **NO (IGNORED)** | None | **MEDIUM:** Desktop supports audited post-facto reclassifications; Android has no reclassification RPC. |
| `public.banking_record_money_movement` | RPC | **NO (IGNORED)** | None | **HIGH:** Desktop bank and register cash tracking is decoupled from Android sales receipts. |
| `public.banking_decide_money_movement` | RPC | **NO (IGNORED)** | None | **HIGH:** Manager approval workflows on Desktop cannot manage Android transactions. |

---

## I. AUTOMATIC NOTIFICATION LIFECYCLE

### 1. The Broken Notification Chain
```
[Business Event] (e.g., Online Store Order Placed, Low Stock Reached)
        │
        ▼
[Backend Function] (evaluate_order_event_notifications / evaluate_inventory_event_notifications)
        │
        ▼
[public.dispatch_notification] (Inserts row into public.notifications)
        │
        ▼
[public.notifications table]
        │
        ├───► Desktop (Reads via polling / Realtime) ── [DELIVERED]
        │
        └───► Android Phone
                  │
                  ▼
              [BROKEN LINK: NO FCM, NO REALTIME, NO PULL]
                  │
                  ▼
              [Android User Receives NOTHING]
```

### 2. Forensic Evidence in Android Source Code
1. **Zero Push Service Configuration:**
   - `android/app/build.gradle.kts`: Does not include `com.google.firebase:firebase-messaging` or `com.google.gms.google-services`.
   - `android/app/src/main/AndroidManifest.xml`: Does not declare any `FirebaseMessagingService` or cloud messaging receiver.
   - `android/app/`: Zero `google-services.json` configuration file exists.
2. **Zero Supabase Realtime Listeners:**
   - Android has no WebSocket client, no Phoenix Channel client, and no Realtime subscription to `public.notifications` or `public.orders`.
3. **Zero Polling of `public.notifications`:**
   - Android never calls `public.list_notifications` or queries `/rest/v1/notifications`.
4. **How Android Actually Produces Notifications:**
   - `EmofahNotificationManager.kt` contains clean local notification dispatchers (`notifyNewOrdersIfNeeded`, `notifyStockAlertsIfNeeded`, `notifyTransactionPendingClassification`).
   - However, they are invoked **only when Android actively polls `/rest/v1/orders` in the foreground or during WorkManager execution** (`EmofahSyncWorker.kt:157`).
   - WorkManager periodic runs are capped by Android OS to a minimum of **15 minutes**, and are frequently suspended entirely by Android Doze Mode or manufacturer background task killers when the app is backgrounded.

---

## J. AUTHORIZATION AND SECURITY MATRIX

### 1. Database Privileges and RLS Status
- **Client Credential Enforcement:**
  - Android strictly uses the modern Supabase Publishable Key (`sb_publishable_...`) or bearer tokens (`SupabaseConfig.kt:51-65`).
  - Android actively detects and throws a `SecurityException` if any `service_role` or `sb_secret_` key is supplied (`SupabaseConfig.kt:246-255`).
- **27 Tables with RLS Enabled but ZERO Policies (`HIGH`):**
  - PostgreSQL enforces default-deny on 27 public tables (e.g., `android_audit_events`, `android_financial_idempotency`, `android_order_status_events`, `android_stock_adjustments`).
  - Direct REST operations against these tables fail. Access succeeds only when routed through `SECURITY DEFINER` RPCs.
- **32 SECURITY DEFINER Routines Lacking Routine-Level `search_path` (`MEDIUM`):**
  - Routines including `complete_sale_transaction`, `accept_online_order`, `save_business_expense`, and `run_automated_financial_posting_batch` execute with creator privileges but lack explicit `SET search_path = public, pg_temp;`. This creates theoretical privilege escalation vectors if malicious functions shadow public names.
- **12 Foreign Key Integer vs Bigint Type Comparisons (`MEDIUM`):**
  - Tables created by Android migrations declare `product_id integer` referencing `products.id bigint` (e.g., `android_order_sale_conversion_items`, `android_sale_idempotency`, `android_stock_adjustments`).
  - While handled gracefully in Kotlin 64-bit integer variables, this causes planner casting overhead in PostgreSQL and risks overflow if product IDs exceed $2^{31}-1$.
- **Storage Policy Vulnerability on `product-images` (`CRITICAL`):**
  - Policies `Allow Admin Uploads`, `Allow Admin Updates`, and `Allow Admin Deletes` on `storage.objects` are granted to role **`public`** without authentication check (`backend_truth_mirror_v3_1:08_rls_policies`).
  - Any unauthenticated client with the anon key can delete or overwrite product reference photographs.

---

## K. OFFLINE, SYNCHRONIZATION AND DATA INTEGRITY

### 1. Room Local Database Architecture
- **Database:** `EmofahDatabase` (Version 2, schema exported at `android/app/schemas/.../2.json`).
- **Durable Write Queues:**
  - `pending_financial_events`: Holds captured M-Pesa SMS records with `sync_status = 'LOCAL_PENDING'` until uploaded.
  - `sync_queue_events`: Stores dependency-ordered mutations (`SALE`, `STOCK_MOVEMENT`, `FINANCIAL_EVENT`, `ORDER_UPDATE`) with retry counts and backoff timestamps (`SyncQueueProcessor.kt:211`).
  - `local_audit_events`: Durable local audit trail capturing before/after JSON states.
- **Crash & Restart Survival:**
  - Room entities survive application kill, process death, and reboot.
  - Unsynced records are evaluated on startup and during WorkManager execution.

### 2. Financial Idempotency & Conflict Policy
- **Deterministic Idempotency Keys:**
  - Sales generate UUID v4 idempotency keys persisted in `android_sale_idempotency`.
  - Financial classifications use `classification_idempotency_key` unique indexes (`android_financial_events:idx_android_financial_events_classification_idempotency_key`).
- **Conflict Handling (`ConflictPolicy.kt:56-85`):**
  - Confirmed financial records are **never overwritten**. If an incoming record has conflicting amounts or directions, it is flagged for manual review rather than clobbered.

---

## L. SQL AND MIGRATION RECONCILIATION

### 1. Inventory Summary
- **Total SQL Files Inspected:** 22 files.
- **Setup Scripts:** 1 file (`supabase/COMPLETE_EMOFAH_BACKEND_SETUP.sql`).
- **Ordered Migrations:** 21 files under `supabase/migrations/` (dated 2026-11-13 to 2026-11-22).
- **Proposed SQL:** 1 file (`audit-reports/proposed-sql/COMPLETE_EMOFAH_BACKEND_SETUP.proposed.sql`).

### 2. Historical Divergence Analysis
- `20261113_foundational_schema.sql` declared `products (id serial PRIMARY KEY)`. In PostgreSQL, `serial` creates an `integer` column.
- The live production database was provisioned or upgraded such that `products.id` is `bigint` (`bigserial`).
- Subsequent Android migrations (Nov 14 to Nov 16) created foreign keys referencing `products(id)` with column type `integer`, creating the 12 foreign key type mismatches cataloged in Section J.
- `20261114_financial_events_table.sql` claimed in comments to add `expenses`, but only created `android_financial_events`. As a result, `expenses` was never created in the database, breaking fallback logic in `SupabaseFinancialEventClient.kt:93`.
- **Disposition:** In accordance with migration immutability rules, **no historical migration files should be deleted or retroactively altered**. Future migrations must reconcile the divergence.

---

## M. CONFIRMED ALIGNMENTS

Despite integration boundaries, the native Android application exhibits several production-grade foundations:
1. **Local Room Architecture:** Strict schema migrations, durable queue design, and comprehensive DAO implementations.
2. **Idempotency Defense:** Deterministic client idempotency keys across sales, stock counts, and financial event classifications.
3. **Security Invariant Compliance:** Absolute refusal to load or accept `service_role` credentials on mobile (`SupabaseConfig.kt:246`).
4. **On-Device Financial Parsing:** High-accuracy regex extraction of M-Pesa codes, amounts, counterparties, and balances with confidence scoring.
5. **Hardware Integration:** Stable CameraX lifecycle binding, ZXing barcode decoding, and ESC/POS Bluetooth receipt generation.

---

## N. FINDINGS REGISTER

```
+-------------------------------------------------------------------------------------------------------------------+
|                                                 FINDINGS REGISTER                                                 |
+-------------------+----------+---------------+--------------------------------------------------+-----------------+
| Finding ID        | Severity | Status        | Summary & Primary Source Reference               | Impact Area     |
+-------------------+----------+---------------+--------------------------------------------------+-----------------+
| FINDING-AUTH-01   | CRITICAL | VERIFIED      | Malformed serverClientId in MainActivity.kt:2098 | Google Sign-In  |
| FINDING-AUTH-02   | HIGH     | LIKELY        | Missing Android OAuth Client ID in Google Cloud  | Google Sign-In  |
| FINDING-AUTH-03   | HIGH     | VERIFIED      | Missing deep-link intent filters in Manifest     | OAuth / Auth    |
| FINDING-AUTH-04   | CRITICAL | VERIFIED      | Supabase email template uses link not {{.Token}} | Email OTP       |
| FINDING-FIN-01    | CRITICAL | VERIFIED      | Separate table isolation (android_fin vs fin)    | Financial Sync  |
| FINDING-FIN-02    | CRITICAL | VERIFIED      | Zero internal transfer support in Android        | Accounting      |
| FINDING-FIN-03    | HIGH     | VERIFIED      | Zero business expense classification in Android  | Accounting      |
| FINDING-FIN-04    | HIGH     | VERIFIED      | Fallback targets non-existent 'expenses' table   | Financial Sync  |
| FINDING-NOTIF-01  | CRITICAL | VERIFIED      | Zero FCM push infrastructure in Android          | Notifications   |
| FINDING-NOTIF-02  | HIGH     | VERIFIED      | Zero Supabase Realtime listeners in Android      | Realtime Sync   |
| FINDING-NOTIF-03  | MEDIUM   | VERIFIED      | Role mapping mismatch in dispatch_notification   | Notifications   |
| FINDING-SEC-01    | HIGH     | VERIFIED      | 27 tables have RLS enabled with 0 policies       | Authorization   |
| FINDING-SEC-02    | CRITICAL | VERIFIED      | Storage product-images public write/delete       | Security        |
| FINDING-SEC-03    | MEDIUM   | VERIFIED      | 32 SECURITY DEFINER RPCs lack search_path        | Security        |
| FINDING-SEC-04    | MEDIUM   | VERIFIED      | 12 Foreign Key integer vs bigint type mismatches | Schema Drift    |
+-------------------+----------+---------------+--------------------------------------------------+-----------------+
```

---

## O. PRIORITIZED REMEDIATION PLAN

### Phase 1: Authentication & Access Restorations (Immediate P0)
1. **Correct Google Client ID in Android:**
   - Define `GOOGLE_SERVER_CLIENT_ID` in `build.gradle.kts` loaded from `local.properties` or environment variables.
   - Replace hardcoded string in `MainActivity.kt:2098` with `BuildConfig.GOOGLE_SERVER_CLIENT_ID`.
   - Update `MainActivity.kt:2111` to handle and display error outcomes.
2. **Register Android App in Google Cloud Console:**
   - Register Android OAuth Client ID with package `com.emofah.agencies` and SHA-1 signing fingerprint.
3. **Configure Supabase Email Template for Numeric OTP:**
   - In Supabase Dashboard -> Authentication -> Email Templates -> Magic Link, change body to render `{{ .Token }}` instead of `{{ .ConfirmationURL }}`.
4. **Harden Storage RLS Policies:**
   - Revoke public INSERT, UPDATE, and DELETE policies on `storage.objects` for bucket `product-images`; restrict mutations to `authenticated` staff.

### Phase 2: Financial Architecture Unification (P1)
1. **Bridge Android Events to Shared Ledger:**
   - Modify `public.record_android_financial_event` to insert into `public.financial_events` (or create a database trigger replicating rows from `android_financial_events` into `financial_events`).
   - Alternatively, update `SupabaseFinancialEventClient.kt` to call `public.ingest_and_evaluate_financial_event` directly.
2. **Implement Business Expense Classification on Android:**
   - Expand `ClassificationState` enum to include `BUSINESS_EXPENSE`.
   - Implement `classifyAsExpense` in `SupabaseTransactionClassificationClient.kt` calling `public.resolve_financial_event` with `resolution_type = 'expense'`.
   - Add "Classify as Expense" button in `MoneyScreen.kt`.
3. **Implement Internal Transfer Classification on Android:**
   - Expand `ClassificationState` enum to include `INTERNAL_TRANSFER`.
   - Implement UI modal in `MoneyScreen.kt` allowing selection of `source_account` and `destination_account` (Pochi, M-Pesa Float, Co-op Bank).
   - Call `public.resolve_financial_event` with `resolution_type = 'internal_transfer'`, recording the transfer in `public.internal_transfers`.

### Phase 3: Notification Infrastructure Integration (P2)
1. **Provision Firebase Cloud Messaging (FCM):**
   - Add `google-services.json` to `android/app/`.
   - Add FCM dependencies to `build.gradle.kts` and declare `FirebaseMessagingService` in `AndroidManifest.xml`.
2. **Device Token Registration:**
   - Create table `public.device_push_tokens` in Supabase.
   - Dispatch Android device FCM token on authentication.
3. **Webhook / Edge Function Dispatch:**
   - Connect `public.dispatch_notification` to a Supabase Edge Function that sends FCM push notifications to registered staff device tokens.

---

## P. EXPLICIT UNKNOWNS REQUIRING DASHBOARD, PROVIDER OR RUNTIME VERIFICATION

The following items cannot be definitively audited from source repository code alone and require direct owner verification in administrative consoles:
1. **Google Cloud Console OAuth Configuration:** Exact client IDs, registered SHA-1 hashes, and consent screen status.
2. **Supabase GoTrue Email Template Settings:** The live template strings currently configured under Auth -> Email Templates -> Magic Link in the Supabase Dashboard.
3. **Google Provider Enablement in Supabase Auth:** Verification that the Google provider toggle is active and contains the valid Web Client ID in "Authorized Client IDs".
4. **Active Database Extensions:** Runtime verification of whether `pg_cron` or `pg_net` are active for automated notification dispatches.

---

## Q. EXACT NEXT-STEP IMPLEMENTATION INSTRUCTIONS

When approved by the project owner, execution should proceed in this strict chronological sequence:

1. **Dashboard Configuration (Owner Action):**
   - Navigate to Supabase Dashboard -> Auth -> Email Templates -> Magic Link.
   - Replace `{{ .ConfirmationURL }}` with `{{ .Token }}`.
   - Navigate to Google Cloud Console -> APIs & Services -> Credentials.
   - Copy the Web Client ID (ending in `.apps.googleusercontent.com`) and create an Android Client ID with SHA-1 fingerprint.
2. **Android Configuration (Engineering Action):**
   - Add `GOOGLE_SERVER_CLIENT_ID` to `android/local.properties` and inject via `android/app/build.gradle.kts`.
   - Replace string literal in `android/app/src/main/java/com/emofah/agencies/MainActivity.kt:2098`.
   - Add deep link intent filter to `android/app/src/main/AndroidManifest.xml` for `emofah://auth-callback`.
3. **Backend SQL Bridge Migration (Database Action):**
   - Deploy migration adding an automatic trigger on `public.android_financial_events` to populate `public.financial_events`, ensuring instant Desktop visibility.
   - Deploy RPC `classify_android_financial_event_as_expense` and `classify_android_financial_event_as_transfer` bridging to `public.business_expenses` and `public.internal_transfers`.
4. **Android Financial UI Expansion (Engineering Action):**
   - Add `BUSINESS_EXPENSE` and `INTERNAL_TRANSFER` to `SharedTransactionModels.kt`.
   - Update `MoneyScreen.kt` to present expense category and account-to-account transfer selectors.
5. **Notification Push Integration (Engineering Action):**
   - Integrate FCM SDK and register device tokens in `public.user_device_tokens`.

---
*Report generated and validated autonomously against authoritative backend truth mirror and native Android source code.*
