package com.emofah.agencies.data

import com.emofah.agencies.BuildConfig
import java.util.Base64

enum class SupabaseKeyType {
    PUBLISHABLE,
    LEGACY_JWT,
    INVALID,
}

data class SupabaseKeyValidation(
    val isValid: Boolean,
    val keyType: SupabaseKeyType,
    val errorMessage: String? = null,
    val isPrivilegedSecret: Boolean = false,
)

data class ResolvedSupabaseConfig(
    val url: String,
    val projectId: String,
    val apiKey: String,
    val activeKeyType: SupabaseKeyType,
    val publicStorageBaseUrl: String,
    val customCloudRecognitionUrl: String,
    val hasExplicitPublishableOverride: Boolean = false,
) {
    val anonKey: String
        get() = apiKey

    val redactedKey: String
        get() = SupabaseConfig.redactKey(apiKey)

    val isConfigured: Boolean
        get() = url.startsWith("https://") && apiKey.isNotBlank() && activeKeyType != SupabaseKeyType.INVALID

    val cloudRecognitionEndpoint: String
        get() = when {
            customCloudRecognitionUrl.startsWith("https://") -> customCloudRecognitionUrl.trim()
            isConfigured -> "${url.trimEnd('/')}/functions/v1/recognize-product"
            else -> ""
        }

    val receiptExtractionEndpoint: String
        get() = if (isConfigured) "${url.trimEnd('/')}/functions/v1/extract-receipt" else ""
}

/**
 * Shared Emofah Supabase backend configuration.
 *
 * Implements modern Supabase Publishable Key (sb_publishable_...) as primary client credential,
 * with optional legacy JWT (eyJ...) compatibility fallback.
 * Strictly prevents privileged keys (service_role / sb_secret_) from being configured.
 *
 * Authoritative Project ID: nbmmfdiqywmkjaltezro
 * Authoritative Project URL: https://nbmmfdiqywmkjaltezro.supabase.co
 */
object SupabaseConfig {
    const val CANONICAL_PROJECT_ID = "nbmmfdiqywmkjaltezro"
    const val CANONICAL_SUPABASE_URL = "https://nbmmfdiqywmkjaltezro.supabase.co"
    const val PRIMARY_PUBLISHABLE_KEY = "sb_publishable_IYNhHXjZ1lPPdRFIpKuonA_ydMHV4t3"
    const val DEFAULT_STORAGE_PATH = "storage/v1/object/public/product-images/"

    private val SERVICE_ROLE_JSON_REGEX = Regex("\"role\"\\s*:\\s*\"service_role\"", RegexOption.IGNORE_CASE)

    private val activeConfig: ResolvedSupabaseConfig = resolveFromBuildConfig()

    val url: String
        get() = activeConfig.url

    val projectId: String
        get() = activeConfig.projectId

    /**
     * Active client API key resolved according to precedence:
     * 1. Explicit modern publishable key (SUPABASE_PUBLISHABLE_KEY or sb_publishable_* in SUPABASE_ANON_KEY) — Primary
     * 2. Default supplied PRIMARY_PUBLISHABLE_KEY — Preferred over legacy JWTs
     * 3. Legacy JWT anon key (SUPABASE_LEGACY_JWT or eyJ* in SUPABASE_ANON_KEY) — Optional compatibility
     */
    val apiKey: String
        get() = activeConfig.apiKey

    /**
     * Backward-compatible alias for all existing client classes and unit tests.
     */
    val anonKey: String
        get() = apiKey

    val activeKeyType: SupabaseKeyType
        get() = activeConfig.activeKeyType

    val redactedKey: String
        get() = redactKey(apiKey)

    val publicStorageBaseUrl: String
        get() = activeConfig.publicStorageBaseUrl

    val customCloudRecognitionUrl: String
        get() = activeConfig.customCloudRecognitionUrl

    val hasExplicitPublishableOverride: Boolean
        get() = activeConfig.hasExplicitPublishableOverride

    @Volatile
    private var accessTokenProvider: (() -> String?)? = null

    fun registerAccessTokenProvider(provider: (() -> String?)?) {
        accessTokenProvider = provider
    }

    fun bearerToken(fallbackKey: String = apiKey): String {
        val token = runCatching { accessTokenProvider?.invoke() }.getOrNull()?.trim()
        return if (!token.isNullOrBlank()) token else fallbackKey
    }

    val isConfigured: Boolean
        get() = activeConfig.isConfigured

    fun resolveFromBuildConfig(): ResolvedSupabaseConfig {
        return resolve(
            configuredUrl = runCatching { BuildConfig.SUPABASE_URL }.getOrNull(),
            publishableKey = runCatching { BuildConfig.SUPABASE_PUBLISHABLE_KEY }.getOrNull(),
            legacyJwtKey = runCatching { BuildConfig.SUPABASE_LEGACY_JWT }.getOrNull(),
            anonKey = runCatching { BuildConfig.SUPABASE_ANON_KEY }.getOrNull(),
            publicStorageBaseUrl = runCatching { BuildConfig.PUBLIC_STORAGE_BASE_URL }.getOrNull(),
            cloudRecognitionUrl = runCatching { BuildConfig.CLOUD_RECOGNITION_URL }.getOrNull(),
        )
    }

    /**
     * Pure configuration resolver supporting isolated unit testing and deterministic precedence:
     * 1. Rejects any privileged secret (sb_secret_ / service_role) across all input slots.
     * 2. Explicit modern publishable key (publishableKey or sb_publishable_* anonKey).
     * 3. Default primary publishable key (unless overridden or blanked for legacy-only testing).
     * 4. Legacy JWT anon key compatibility fallback.
     * 5. Final fallback to PRIMARY_PUBLISHABLE_KEY.
     */
    fun resolve(
        configuredUrl: String? = null,
        publishableKey: String? = null,
        legacyJwtKey: String? = null,
        anonKey: String? = null,
        publicStorageBaseUrl: String? = null,
        cloudRecognitionUrl: String? = null,
        defaultPublishableKey: String = PRIMARY_PUBLISHABLE_KEY,
    ): ResolvedSupabaseConfig {
        val cleanUrl = configuredUrl?.trim()?.takeIf { it.startsWith("https://") } ?: CANONICAL_SUPABASE_URL
        val cleanStorageUrl = publicStorageBaseUrl?.trim()?.takeIf { it.startsWith("https://") }
            ?: "$CANONICAL_SUPABASE_URL/$DEFAULT_STORAGE_PATH"
        val cleanCloudUrl = cloudRecognitionUrl?.trim().orEmpty()

        val rawPub = publishableKey?.trim().orEmpty()
        val rawLegacy = legacyJwtKey?.trim().orEmpty()
        val rawAnon = anonKey?.trim().orEmpty()

        for (candidate in listOf(rawPub, rawLegacy, rawAnon)) {
            if (candidate.isNotBlank()) {
                val validation = validateKey(candidate)
                if (validation.isPrivilegedSecret) {
                    throw SecurityException(validation.errorMessage)
                }
            }
        }

        var candidatePublishable: String? = null
        var candidateLegacy: String? = null

        if (rawAnon.isNotBlank()) {
            if (rawAnon.startsWith("sb_publishable_")) {
                candidatePublishable = rawAnon
            } else if (rawAnon.startsWith("eyJ")) {
                candidateLegacy = rawAnon
            }
        }
        if (rawPub.isNotBlank()) {
            candidatePublishable = rawPub
        }
        if (rawLegacy.isNotBlank()) {
            candidateLegacy = rawLegacy
        }

        var selectedKey = ""
        var selectedType = SupabaseKeyType.INVALID
        var hasExplicitOverride = false

        if (!candidatePublishable.isNullOrBlank()) {
            val pubValidation = validateKey(candidatePublishable)
            if (pubValidation.isValid && pubValidation.keyType == SupabaseKeyType.PUBLISHABLE) {
                selectedKey = candidatePublishable
                selectedType = SupabaseKeyType.PUBLISHABLE
                hasExplicitOverride = candidatePublishable != PRIMARY_PUBLISHABLE_KEY
            }
        }

        if (selectedKey.isBlank() && defaultPublishableKey.isNotBlank()) {
            val defaultValidation = validateKey(defaultPublishableKey)
            if (defaultValidation.isValid && defaultValidation.keyType == SupabaseKeyType.PUBLISHABLE) {
                selectedKey = defaultPublishableKey
                selectedType = SupabaseKeyType.PUBLISHABLE
                hasExplicitOverride = false
            }
        }

        if (selectedKey.isBlank() && !candidateLegacy.isNullOrBlank()) {
            val legacyValidation = validateKey(candidateLegacy)
            if (legacyValidation.isValid && legacyValidation.keyType == SupabaseKeyType.LEGACY_JWT) {
                selectedKey = candidateLegacy
                selectedType = SupabaseKeyType.LEGACY_JWT
                hasExplicitOverride = true
            }
        }

        if (selectedKey.isBlank()) {
            selectedKey = PRIMARY_PUBLISHABLE_KEY
            selectedType = SupabaseKeyType.PUBLISHABLE
            hasExplicitOverride = false
        }

        return ResolvedSupabaseConfig(
            url = cleanUrl,
            projectId = CANONICAL_PROJECT_ID,
            apiKey = selectedKey,
            activeKeyType = selectedType,
            publicStorageBaseUrl = cleanStorageUrl,
            customCloudRecognitionUrl = cleanCloudUrl,
            hasExplicitPublishableOverride = hasExplicitOverride,
        )
    }

    /**
     * Validates a candidate Supabase client credential.
     * Rejects privileged secret keys immediately and classifies public keys into
     * PUBLISHABLE or LEGACY_JWT.
     */
    fun validateKey(candidate: String?): SupabaseKeyValidation {
        val trimmed = candidate?.trim().orEmpty()
        if (trimmed.isBlank()) {
            return SupabaseKeyValidation(
                isValid = false,
                keyType = SupabaseKeyType.INVALID,
                errorMessage = "API key is blank or missing.",
            )
        }

        // Security Invariant: Detect and reject privileged / service_role keys
        if (trimmed.startsWith("sb_secret_", ignoreCase = true) ||
            trimmed.contains("service_role", ignoreCase = true)
        ) {
            return SupabaseKeyValidation(
                isValid = false,
                keyType = SupabaseKeyType.INVALID,
                isPrivilegedSecret = true,
                errorMessage = "CRITICAL SECURITY VIOLATION: Privileged secret/service_role key detected. Never configure secret credentials in client applications.",
            )
        }

        // Modern Publishable Key format (sb_publishable_...)
        if (trimmed.startsWith("sb_publishable_") && trimmed.length >= 25) {
            return SupabaseKeyValidation(
                isValid = true,
                keyType = SupabaseKeyType.PUBLISHABLE,
            )
        }

        // Legacy JWT anon key format (eyJ...)
        if (trimmed.startsWith("eyJ")) {
            val parts = trimmed.split(".")
            if (parts.size == 3) {
                val payloadJson = runCatching {
                    String(Base64.getUrlDecoder().decode(parts[1]), Charsets.UTF_8)
                }.getOrNull()
                if (payloadJson != null && SERVICE_ROLE_JSON_REGEX.containsMatchIn(payloadJson)) {
                    return SupabaseKeyValidation(
                        isValid = false,
                        keyType = SupabaseKeyType.INVALID,
                        isPrivilegedSecret = true,
                        errorMessage = "CRITICAL SECURITY VIOLATION: Privileged service_role JWT detected. Never configure secret credentials in client applications.",
                    )
                }
                return SupabaseKeyValidation(
                    isValid = true,
                    keyType = SupabaseKeyType.LEGACY_JWT,
                )
            }
        }

        return SupabaseKeyValidation(
            isValid = false,
            keyType = SupabaseKeyType.INVALID,
            errorMessage = "Unsupported key format: ${redactKey(trimmed)}. Expected modern publishable key (sb_publishable_...) or legacy JWT (eyJ...).",
        )
    }

    /**
     * Safely redacts an API key for logs and diagnostics without exposing credentials.
     */
    fun redactKey(rawKey: String?): String {
        val trimmed = rawKey?.trim().orEmpty()
        if (trimmed.isBlank()) return "(none)"
        if (trimmed.length <= 10) return "${trimmed.take(3)}***"
        return if (trimmed.startsWith("sb_publishable_")) {
            "sb_publishable_...${trimmed.takeLast(4)}"
        } else if (trimmed.startsWith("eyJ")) {
            "eyJ...${trimmed.takeLast(4)}"
        } else {
            "${trimmed.take(4)}...${trimmed.takeLast(4)}"
        }
    }

    /**
     * Resolves relative filenames stored in `public.products.image_url` against
     * `PUBLIC_STORAGE_BASE_URL`, while keeping valid http(s) URLs intact.
     */
    fun normalizeProductImageUrl(rawImageUrl: String?): String? {
        val trimmed = rawImageUrl?.trim()?.takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
            ?: return null
        if (trimmed.startsWith("https://", ignoreCase = true) || trimmed.startsWith("http://", ignoreCase = true)) {
            return trimmed
        }
        val base = publicStorageBaseUrl.trimEnd('/')
        if (base.isBlank()) return trimmed
        val cleanPath = trimmed.trimStart('/')
            .removePrefix("product-images/")
        return "$base/$cleanPath"
    }

    val cloudRecognitionEndpoint: String
        get() = activeConfig.cloudRecognitionEndpoint

    val receiptExtractionEndpoint: String
        get() = activeConfig.receiptExtractionEndpoint
}
