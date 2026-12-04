package com.emofah.agencies

import com.emofah.agencies.auth.AuthSessionStore
import com.emofah.agencies.auth.AuthUserSession
import com.emofah.agencies.auth.SecureKeyValueStore
import com.emofah.agencies.data.local.entities.PendingFinancialEventEntity
import com.emofah.agencies.data.local.entities.SyncState
import com.emofah.agencies.data.sync.SyncPassSummary
import com.emofah.agencies.data.sync.SyncWorkerOutcomeMapper
import com.emofah.agencies.data.sync.WorkerAction
import com.emofah.agencies.financial.BusinessBalanceCalculator
import com.emofah.agencies.financial.BusinessBalanceReport
import com.emofah.agencies.financial.MpesaInflowAttributionPolicy
import com.emofah.agencies.financial.MpesaMonitoringRepository
import com.emofah.agencies.financial.SupabaseTransactionClassificationClient
import com.emofah.agencies.orders.OrderStatusRpcOutcome
import com.emofah.agencies.orders.SupabaseOrderStatusClient
import com.emofah.agencies.sales.StaffRole
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class ForensicRepairsRegressionTest {

    private fun sampleEvent(
        id: String,
        direction: String = "INFLOW",
        channel: String? = "RECEIVED_MONEY",
        amount: Double = 1500.0,
        status: String = "PENDING_CLASSIFICATION",
        syncStatus: String = SyncState.SERVER_CONFIRMED,
    ): PendingFinancialEventEntity {
        val parsed = channel?.let { JSONObject().put("channel", it).toString() }
        return PendingFinancialEventEntity(
            eventId = id,
            source = "MPESA_SMS",
            amount = amount,
            currency = "KES",
            transactionReference = "REF-$id",
            counterparty = "CUSTOMER",
            direction = direction,
            rawEvidence = "Confirmed.",
            parsedJson = parsed,
            provisionalCategory = status,
            classificationConfidence = 1.0f,
            reviewStatus = status,
            syncStatus = syncStatus,
            eventTimestampEpochMs = 1_763_900_000_000L,
            classificationStatus = status,
            excludesFromBalance = false,
        )
    }

    @Test
    fun `isRevenueEligibleTransaction allows customer inflows and rejects outflows transfers deposits and reversals`() {
        val received = sampleEvent("in-1", direction = "INFLOW", channel = "RECEIVED_MONEY")
        val legacyNoChannel = sampleEvent("in-2", direction = "INFLOW", channel = null)
        val outflow = sampleEvent("out-1", direction = "OUTFLOW", channel = "PAYBILL")
        val transfer = sampleEvent("tr-1", direction = "TRANSFER", channel = "SEND_MONEY")
        val cashDeposit = sampleEvent("dep-1", direction = "INFLOW", channel = "CASH_DEPOSIT")
        val deposit = sampleEvent("dep-2", direction = "INFLOW", channel = "DEPOSIT")
        val reversal = sampleEvent("rev-1", direction = "INFLOW", channel = "REVERSAL")
        val agentWithdraw = sampleEvent("wd-1", direction = "INFLOW", channel = "WITHDRAW_AGENT")

        assertTrue(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(received))
        assertTrue(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(legacyNoChannel))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(outflow))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(transfer))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(cashDeposit))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(deposit))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(reversal))
        assertFalse(MpesaInflowAttributionPolicy.isRevenueEligibleTransaction(agentWithdraw))
    }

    @Test
    fun `parseOccurredTextEpochMs preserves M-Pesa East Africa timestamps instead of defaulting to capture time`() {
        val twoDigitYearMs = MpesaMonitoringRepository.parseOccurredTextEpochMs("15/11/26 at 10:14 AM")
        val expectedTwoDigitMs = ZonedDateTime.of(2026, 11, 15, 10, 14, 0, 0, ZoneId.of("Africa/Nairobi"))
            .toInstant().toEpochMilli()
        assertEquals(expectedTwoDigitMs, twoDigitYearMs)

        val fourDigitYearPmMs = MpesaMonitoringRepository.parseOccurredTextEpochMs("5/4/2026 at 3:05 PM")
        val expectedFourDigitMs = ZonedDateTime.of(2026, 4, 5, 15, 5, 0, 0, ZoneId.of("Africa/Nairobi"))
            .toInstant().toEpochMilli()
        assertEquals(expectedFourDigitMs, fourDigitYearPmMs)

        assertNull(MpesaMonitoringRepository.parseOccurredTextEpochMs(null))
        assertNull(MpesaMonitoringRepository.parseOccurredTextEpochMs("not a date"))
    }

    @Test
    fun `resolveDisplayReport preserves authoritative full-history server summary and merges only unsynced local events`() {
        val summaryJson = JSONObject().apply {
            put("business_balance", 54200.0)
            put("business_product_net", 40000.0)
            put("business_product_count", 18)
            put("business_service_net", 14200.0)
            put("business_service_count", 11)
            put("pending_count", 2)
            put("pending_excluded_amount", 3000.0)
            put("non_business_count", 1)
            put("non_business_excluded_amount", 500.0)
        }
        val parsedServerSummary = SupabaseTransactionClassificationClient.parseSummaryReport(summaryJson)
        assertNotNull(parsedServerSummary)

        val confirmedLocal = sampleEvent(
            id = "srv-already-counted",
            amount = 40000.0,
            status = "BUSINESS_PRODUCT",
            syncStatus = SyncState.SERVER_CONFIRMED,
        )
        val unsyncedPending = sampleEvent(
            id = "local-queued",
            amount = 1200.0,
            status = "PENDING_CLASSIFICATION",
            syncStatus = SyncState.LOCAL_PENDING,
        )
        val unsyncedClassified = sampleEvent(
            id = "local-classified",
            amount = 800.0,
            status = "BUSINESS_SERVICE",
            syncStatus = SyncState.LOCAL_PENDING,
        )

        val resolved = BusinessBalanceCalculator.resolveDisplayReport(
            serverSummary = parsedServerSummary,
            localEvents = listOf(confirmedLocal, unsyncedPending, unsyncedClassified),
        )

        assertEquals(55000.0, resolved.businessBalance, 0.01)
        assertEquals(40000.0, resolved.businessProductNet, 0.01)
        assertEquals(15000.0, resolved.businessServiceNet, 0.01)
        assertEquals(3, resolved.pendingCount)
        assertEquals(4200.0, resolved.pendingExcludedAmount, 0.01)
        assertEquals(2, resolved.localWaitingUploadCount)
    }

    @Test
    fun `parseRpcResponse returns RpcMissing without falling back to unsafe table patch`() {
        val outcome = SupabaseOrderStatusClient.parseRpcResponse(
            statusCode = 404,
            rawBody = """{"code":"PGRST202","message":"Could not find the function public.update_android_order_status"}""",
        )
        assertTrue(outcome is OrderStatusRpcOutcome.RpcMissing)
    }

    @Test
    fun `AuthSessionStore fails closed and records error when SecureKeyValueStore encryption fails`() {
        val failingStore = object : SecureKeyValueStore {
            override fun getString(key: String): String? = null
            override fun putString(key: String, value: String?) = Unit
            override fun tryPutString(key: String, value: String?): Boolean = false
            override fun remove(key: String) = Unit
        }
        val sessionStore = AuthSessionStore(failingStore)
        val session = AuthUserSession(
            accessToken = "tok",
            refreshToken = "ref",
            expiresAtEpochMs = 2_000_000_000_000L,
            userId = "u1",
            email = "cashier@emofah.test",
            displayName = "Cashier",
            staffRole = StaffRole.CASHIER,
            rawRoleClaim = "cashier",
            lastAuthenticatedAtEpochMs = 1_760_000_000_000L,
        )

        assertFalse(sessionStore.saveSession(session))
        assertNotNull(sessionStore.readLastError())
    }

    @Test
    fun `SyncWorkerOutcomeMapper halts retries when session expiry produces authBlockedCount`() {
        val summary = SyncPassSummary(
            attemptedCount = 0,
            syncedCount = 0,
            retryableCount = 0,
            conflictCount = 0,
            authBlockedCount = 1,
            deferredCount = 0,
            skippedOffline = false,
        )
        assertEquals(
            WorkerAction.FAILURE_AUTH_HOLD,
            SyncWorkerOutcomeMapper.decideAction(summary, runAttemptCount = 0),
        )
    }
}
