package com.emofah.agencies.data

import com.emofah.agencies.BuildConfig
import com.emofah.agencies.auth.SupabaseAuthClient
import com.emofah.agencies.data.catalog.SupabaseProductRegistrationClient
import com.emofah.agencies.sales.SupabaseSaleRpcClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.util.Base64

class SupabasePublishableKeyConfigTest {

    @Test
    fun validateKey_recognizesModernPublishableKey() {
        val validation = SupabaseConfig.validateKey(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY)
        assertTrue(validation.isValid)
        assertEquals(SupabaseKeyType.PUBLISHABLE, validation.keyType)
        assertFalse(validation.isPrivilegedSecret)
        assertNull(validation.errorMessage)
    }

    @Test
    fun validateKey_recognizesLegacyJwtAnonKey() {
        val mockJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ibW1mZGlxeXdta2phbHRlenJvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc1NTcwNzQsImV4cCI6MjA4MzEzMzA3NH0.LvAJ0xmBohmOKW-7Va8poTsbqJACNMY87SAnZnzqqTs"
        val validation = SupabaseConfig.validateKey(mockJwt)
        assertTrue(validation.isValid)
        assertEquals(SupabaseKeyType.LEGACY_JWT, validation.keyType)
        assertFalse(validation.isPrivilegedSecret)
    }

    @Test
    fun validateKey_strictlyRejectsPrivilegedSecretAndServiceRoleKeys() {
        val secretKey = "sb_secret_abcdef1234567890abcdef1234567890"
        val secretValidation = SupabaseConfig.validateKey(secretKey)
        assertFalse(secretValidation.isValid)
        assertEquals(SupabaseKeyType.INVALID, secretValidation.keyType)
        assertTrue(secretValidation.isPrivilegedSecret)
        assertTrue(secretValidation.errorMessage?.contains("CRITICAL SECURITY VIOLATION") == true)

        val serviceRoleKey = "service_role_key_should_never_be_in_client"
        val srValidation = SupabaseConfig.validateKey(serviceRoleKey)
        assertFalse(srValidation.isValid)
        assertEquals(SupabaseKeyType.INVALID, srValidation.keyType)
        assertTrue(srValidation.isPrivilegedSecret)

        val encodedHeader = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("""{"alg":"HS256","typ":"JWT"}""".toByteArray(Charsets.UTF_8))
        val encodedPayload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("""{"iss":"supabase","role":"service_role"}""".toByteArray(Charsets.UTF_8))
        val encodedServiceRoleJwt = "$encodedHeader.$encodedPayload.test_sig"
        val jwtValidation = SupabaseConfig.validateKey(encodedServiceRoleJwt)
        assertFalse(jwtValidation.isValid)
        assertEquals(SupabaseKeyType.INVALID, jwtValidation.keyType)
        assertTrue(jwtValidation.isPrivilegedSecret)
        assertTrue(jwtValidation.errorMessage?.contains("CRITICAL SECURITY VIOLATION") == true)
    }

    @Test
    fun validateKey_rejectsMalformedOrEmptyKeys() {
        assertFalse(SupabaseConfig.validateKey("").isValid)
        assertFalse(SupabaseConfig.validateKey(null).isValid)
        assertFalse(SupabaseConfig.validateKey("short").isValid)
    }

    @Test
    fun redactKey_safelyMasksCredentialsWithoutExposingFullValue() {
        val redactedPublishable = SupabaseConfig.redactKey(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY)
        assertEquals("sb_publishable_...V4t3", redactedPublishable)

        val redactedJwt = SupabaseConfig.redactKey("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig9999")
        assertEquals("eyJ...9999", redactedJwt)

        assertEquals("(none)", SupabaseConfig.redactKey(""))
        assertEquals("(none)", SupabaseConfig.redactKey(null))
    }

    @Test
    fun supabaseConfig_initializesWithPrimaryPublishableKeyDefaults() {
        val defaultResolved = SupabaseConfig.resolve()
        assertEquals("https://nbmmfdiqywmkjaltezro.supabase.co", defaultResolved.url)
        assertEquals("nbmmfdiqywmkjaltezro", defaultResolved.projectId)
        assertTrue(defaultResolved.isConfigured)
        assertEquals(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY, defaultResolved.apiKey)
        assertEquals(defaultResolved.apiKey, defaultResolved.anonKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, defaultResolved.activeKeyType)
        assertFalse(defaultResolved.hasExplicitPublishableOverride)

        val expectedSingletonKey = if (SupabaseConfig.hasExplicitPublishableOverride) {
            BuildConfig.SUPABASE_PUBLISHABLE_KEY.trim()
        } else {
            SupabaseConfig.PRIMARY_PUBLISHABLE_KEY
        }
        assertTrue(SupabaseConfig.url.startsWith("https://"))
        assertEquals(SupabaseConfig.CANONICAL_PROJECT_ID, SupabaseConfig.projectId)
        assertTrue(SupabaseConfig.isConfigured)
        assertEquals(expectedSingletonKey, SupabaseConfig.apiKey)
        assertEquals(SupabaseConfig.apiKey, SupabaseConfig.anonKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, SupabaseConfig.activeKeyType)
    }

    @Test
    fun resolve_handlesMissingAndEmptyConfigurationWithCanonicalDefaults() {
        val nullResolved = SupabaseConfig.resolve(
            configuredUrl = null,
            publishableKey = null,
            legacyJwtKey = null,
            anonKey = null,
            publicStorageBaseUrl = null,
            cloudRecognitionUrl = null,
        )
        assertEquals(SupabaseConfig.CANONICAL_SUPABASE_URL, nullResolved.url)
        assertEquals(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY, nullResolved.apiKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, nullResolved.activeKeyType)
        assertTrue(nullResolved.isConfigured)

        val blankResolved = SupabaseConfig.resolve(
            configuredUrl = "   ",
            publishableKey = "   ",
            legacyJwtKey = "   ",
            anonKey = "   ",
            publicStorageBaseUrl = "   ",
            cloudRecognitionUrl = "   ",
        )
        assertEquals(SupabaseConfig.CANONICAL_SUPABASE_URL, blankResolved.url)
        assertEquals(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY, blankResolved.apiKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, blankResolved.activeKeyType)
        assertTrue(blankResolved.isConfigured)
    }

    @Test
    fun resolve_supportsExternalPublishableKeyOverrides() {
        val overrideKey = "sb_publishable_test_fixture_override_1234567890"
        val fromPublishable = SupabaseConfig.resolve(
            configuredUrl = "https://custom-project.supabase.co",
            publishableKey = overrideKey,
        )
        assertEquals("https://custom-project.supabase.co", fromPublishable.url)
        assertEquals(overrideKey, fromPublishable.apiKey)
        assertEquals(overrideKey, fromPublishable.anonKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, fromPublishable.activeKeyType)
        assertTrue(fromPublishable.hasExplicitPublishableOverride)

        val anonOverrideKey = "sb_publishable_test_fixture_anon_1234567890"
        val fromAnon = SupabaseConfig.resolve(anonKey = anonOverrideKey)
        assertEquals(anonOverrideKey, fromAnon.apiKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, fromAnon.activeKeyType)
        assertTrue(fromAnon.hasExplicitPublishableOverride)
    }

    @Test
    fun resolve_prefersModernPublishableKeyOverLegacyJwtInAnonOrLegacySlot() {
        val legacyJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0.test_sig"

        // Legacy JWT injected via SUPABASE_ANON_KEY must NOT override PRIMARY_PUBLISHABLE_KEY
        val withLegacyAnonOnly = SupabaseConfig.resolve(
            publishableKey = "",
            legacyJwtKey = legacyJwt,
            anonKey = legacyJwt,
        )
        assertEquals(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY, withLegacyAnonOnly.apiKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, withLegacyAnonOnly.activeKeyType)
        assertFalse(withLegacyAnonOnly.hasExplicitPublishableOverride)

        // Explicit publishable key takes precedence over both anonKey and legacyJwtKey
        val explicitPub = "sb_publishable_test_fixture_primary_9876543210"
        val multiSource = SupabaseConfig.resolve(
            publishableKey = explicitPub,
            legacyJwtKey = legacyJwt,
            anonKey = "sb_publishable_test_fixture_secondary_0000",
        )
        assertEquals(explicitPub, multiSource.apiKey)
        assertEquals(SupabaseKeyType.PUBLISHABLE, multiSource.activeKeyType)
        assertTrue(multiSource.hasExplicitPublishableOverride)
    }

    @Test
    fun resolve_usesLegacyJwtOnlyWhenNoPublishableKeyIsAvailable() {
        val legacyJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0.test_sig"
        val legacyFallback = SupabaseConfig.resolve(
            publishableKey = null,
            legacyJwtKey = legacyJwt,
            anonKey = null,
            defaultPublishableKey = "",
        )
        assertEquals(legacyJwt, legacyFallback.apiKey)
        assertEquals(SupabaseKeyType.LEGACY_JWT, legacyFallback.activeKeyType)
        assertTrue(legacyFallback.isConfigured)
    }

    @Test
    fun resolve_rejectsPrivilegedSecretsAcrossAllInputSlotsWithoutLeakingSecret() {
        val secretFixture = "sb_secret_test_fixture_must_never_leak_99999"
        try {
            SupabaseConfig.resolve(anonKey = secretFixture)
            fail("Expected SecurityException for privileged secret in anonKey")
        } catch (ex: SecurityException) {
            assertTrue(ex.message?.contains("CRITICAL SECURITY VIOLATION") == true)
            assertFalse(ex.message?.contains(secretFixture) == true)
        }

        val encodedHeader = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("""{"alg":"HS256","typ":"JWT"}""".toByteArray(Charsets.UTF_8))
        val encodedPayload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("""{"role":"service_role"}""".toByteArray(Charsets.UTF_8))
        val serviceRoleJwt = "$encodedHeader.$encodedPayload.sig"
        try {
            SupabaseConfig.resolve(legacyJwtKey = serviceRoleJwt)
            fail("Expected SecurityException for service_role JWT in legacyJwtKey")
        } catch (ex: SecurityException) {
            assertTrue(ex.message?.contains("CRITICAL SECURITY VIOLATION") == true)
            assertFalse(ex.message?.contains(serviceRoleJwt) == true)
        }
    }

    @Test
    fun resolve_isIsolatedAndIndependentOfTestExecutionOrder() {
        val snapshotUrl = SupabaseConfig.url
        val snapshotKey = SupabaseConfig.apiKey
        val snapshotType = SupabaseConfig.activeKeyType

        val first = SupabaseConfig.resolve(
            configuredUrl = "https://isolated-one.supabase.co",
            publishableKey = "sb_publishable_test_fixture_isolated_11111111",
        )
        val second = SupabaseConfig.resolve()

        assertEquals("https://isolated-one.supabase.co", first.url)
        assertEquals(SupabaseConfig.PRIMARY_PUBLISHABLE_KEY, second.apiKey)
        assertEquals(snapshotUrl, SupabaseConfig.url)
        assertEquals(snapshotKey, SupabaseConfig.apiKey)
        assertEquals(snapshotType, SupabaseConfig.activeKeyType)
    }

    @Test
    fun supabaseClients_initializeCleanlyWithResolvedConfiguration() {
        val resolved = SupabaseConfig.resolve(
            configuredUrl = "https://client-check.supabase.co",
            publishableKey = "sb_publishable_test_fixture_client_1234567890",
        )
        val authClient = SupabaseAuthClient(supabaseUrl = resolved.url, anonKey = resolved.anonKey)
        val saleClient = SupabaseSaleRpcClient(supabaseUrl = resolved.url, anonKey = resolved.anonKey)
        val registrationClient = SupabaseProductRegistrationClient(
            supabaseUrl = resolved.url,
            anonKey = resolved.anonKey,
        )

        assertNotNull(authClient)
        assertNotNull(saleClient)
        assertNotNull(registrationClient)
        assertEquals(
            "https://client-check.supabase.co/functions/v1/recognize-product",
            resolved.cloudRecognitionEndpoint,
        )
        assertEquals(
            "https://client-check.supabase.co/functions/v1/extract-receipt",
            resolved.receiptExtractionEndpoint,
        )
        SupabaseConfig.registerAccessTokenProvider(null)
        assertEquals(resolved.anonKey, SupabaseConfig.bearerToken(resolved.anonKey))
    }

    @Test
    fun normalizeProductImageUrl_resolvesRelativeAndPreservesAbsoluteUrls() {
        val absoluteUrl = "https://example.com/item.png"
        assertEquals(absoluteUrl, SupabaseConfig.normalizeProductImageUrl(absoluteUrl))

        val relative = "product-images/pen.jpg"
        assertEquals(
            "https://nbmmfdiqywmkjaltezro.supabase.co/storage/v1/object/public/product-images/pen.jpg",
            SupabaseConfig.normalizeProductImageUrl(relative)
        )

        assertNull(SupabaseConfig.normalizeProductImageUrl(null))
        assertNull(SupabaseConfig.normalizeProductImageUrl(""))
        assertNull(SupabaseConfig.normalizeProductImageUrl("null"))
    }
}
