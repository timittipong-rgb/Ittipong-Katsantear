export type GoogleErrorCode =
  | "AUTH_EXPIRED"
  | "INSUFFICIENT_SCOPE"
  | "SCOPE_DISABLED"
  | "QUOTA_EXCEEDED"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "API_ERROR";

export class GoogleApiModuleError extends Error {
  readonly code: GoogleErrorCode;
  readonly statusCode?: number;
  readonly retryAfterMs?: number;
  readonly originalError?: unknown;

  constructor(params: {
    code: GoogleErrorCode;
    message: string;
    statusCode?: number;
    retryAfterMs?: number;
    originalError?: unknown;
  }) {
    super(params.message);
    this.name = "GoogleApiModuleError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.retryAfterMs = params.retryAfterMs;
    this.originalError = params.originalError;
  }
}

export function assertRequiredScope(isEnabled: boolean, scopeLabel: string): void {
  if (!isEnabled) {
    throw new GoogleApiModuleError({
      code: "SCOPE_DISABLED",
      statusCode: 403,
      message: `Required scope '${scopeLabel}' is disabled in ScopeRegistryConfig. Enable it explicitly and register it on Google Cloud Console OAuth Consent Screen.`
    });
  }
}

interface GaxiosLikeError {
  code?: number | string;
  status?: number;
  message?: string;
  response?: {
    status?: number;
    headers?: Record<string, string>;
    data?: {
      error?: string | { message?: string; errors?: Array<{ reason?: string; message?: string }> };
      error_description?: string;
    };
  };
}

export function normalizeGoogleError(err: unknown): GoogleApiModuleError {
  if (err instanceof GoogleApiModuleError) return err;

  const e = err as GaxiosLikeError;
  const status = e?.response?.status ?? e?.status ?? (typeof e?.code === "number" ? e.code : undefined);
  const rawDataError = e?.response?.data?.error;
  const reason = typeof rawDataError === "object" ? rawDataError?.errors?.[0]?.reason : undefined;
  const errorStr = typeof rawDataError === "string" ? rawDataError : "";
  const msg =
    (typeof rawDataError === "object" ? rawDataError?.message : undefined) ||
    e?.response?.data?.error_description ||
    e?.message ||
    "Unknown Google API error";

  const retryAfterHeader = e?.response?.headers?.["retry-after"];
  const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : undefined;

  if (errorStr === "invalid_grant" || status === 401 || msg.includes("invalid_grant")) {
    return new GoogleApiModuleError({
      code: "AUTH_EXPIRED",
      statusCode: status ?? 401,
      message: `OAuth token expired or revoked: ${msg}`,
      originalError: err
    });
  }

  if (
    status === 429 ||
    reason === "rateLimitExceeded" ||
    reason === "userRateLimitExceeded" ||
    reason === "quotaExceeded"
  ) {
    return new GoogleApiModuleError({
      code: "QUOTA_EXCEEDED",
      statusCode: status ?? 429,
      retryAfterMs: retryAfterMs && !Number.isNaN(retryAfterMs) ? retryAfterMs : 2000,
      message: `Google API rate limit or quota exceeded: ${msg}`,
      originalError: err
    });
  }

  if (status === 403 && (reason === "insufficientPermissions" || msg.toLowerCase().includes("insufficient"))) {
    return new GoogleApiModuleError({
      code: "INSUFFICIENT_SCOPE",
      statusCode: 403,
      message: `Insufficient OAuth scope for this Google API operation: ${msg}`,
      originalError: err
    });
  }

  if (status === 404) {
    return new GoogleApiModuleError({
      code: "NOT_FOUND",
      statusCode: 404,
      message: `Google API resource not found: ${msg}`,
      originalError: err
    });
  }

  if (status === 400) {
    return new GoogleApiModuleError({
      code: "BAD_REQUEST",
      statusCode: 400,
      message: `Invalid request to Google API: ${msg}`,
      originalError: err
    });
  }

  return new GoogleApiModuleError({
    code: "API_ERROR",
    statusCode: status,
    message: msg,
    originalError: err
  });
}

export async function withGoogleRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 500
): Promise<T> {
  let lastError: GoogleApiModuleError | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      const normalized = normalizeGoogleError(err);
      lastError = normalized;
      const isRetryable =
        normalized.code === "QUOTA_EXCEEDED" ||
        (normalized.statusCode !== undefined && normalized.statusCode >= 500);

      if (!isRetryable || attempt === maxRetries) {
        throw normalized;
      }

      const jitter = Math.floor(Math.random() * 200);
      const waitMs = normalized.retryAfterMs ?? baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError ?? new GoogleApiModuleError({ code: "API_ERROR", message: "Retry exhausted" });
}
