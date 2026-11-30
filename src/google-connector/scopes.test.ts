import test from "node:test";
import assert from "node:assert/strict";
import {
  getActiveScopes,
  getScopeComplianceWarnings,
  GOOGLE_EXPLICIT_SCOPES,
  isScopeEnabled,
  type ScopeRegistryConfig
} from "./config/scopes";
import { assertRequiredScope, GoogleApiModuleError, normalizeGoogleError } from "./utils/googleErrors";

test("getActiveScopes returns only enabled explicit scopes and rejects wildcards", () => {
  const active = getActiveScopes(undefined, GOOGLE_EXPLICIT_SCOPES);
  assert.ok(active.includes("https://www.googleapis.com/auth/gmail.readonly"));
  assert.equal(active.includes("https://www.googleapis.com/auth/gmail.send"), false);

  const badConfig: ScopeRegistryConfig = {
    ...GOOGLE_EXPLICIT_SCOPES,
    drive: [
      {
        scope: "https://www.googleapis.com/auth/*",
        enabled: true,
        classification: "RESTRICTED",
        description: "Invalid wildcard"
      }
    ]
  };
  assert.throws(() => getActiveScopes(undefined, badConfig), /Wildcard scopes are forbidden/);
});

test("isScopeEnabled and getScopeComplianceWarnings classify sensitive and restricted scopes", () => {
  assert.equal(isScopeEnabled("https://www.googleapis.com/auth/drive.file", GOOGLE_EXPLICIT_SCOPES), true);
  assert.equal(isScopeEnabled("https://www.googleapis.com/auth/gmail.send", GOOGLE_EXPLICIT_SCOPES), false);

  const warnings = getScopeComplianceWarnings(GOOGLE_EXPLICIT_SCOPES);
  assert.ok(warnings.some((w) => w.classification === "RESTRICTED" && w.service === "gmail"));
  assert.ok(warnings.some((w) => w.classification === "SENSITIVE" && w.service === "calendar"));
  assert.equal(warnings.some((w) => w.scope.endsWith("drive.file")), false);
});

test("assertRequiredScope and normalizeGoogleError map auth, scope, and quota errors accurately", () => {
  assert.throws(
    () => assertRequiredScope(false, "gmail.send"),
    (err: unknown) => err instanceof GoogleApiModuleError && err.code === "SCOPE_DISABLED"
  );

  const authErr = normalizeGoogleError({ response: { status: 401, data: { error: "invalid_grant" } } });
  assert.equal(authErr.code, "AUTH_EXPIRED");

  const quotaErr = normalizeGoogleError({ response: { status: 429, headers: { "retry-after": "5" } } });
  assert.equal(quotaErr.code, "QUOTA_EXCEEDED");
  assert.equal(quotaErr.retryAfterMs, 5000);

  const scopeErr = normalizeGoogleError({
    response: { status: 403, data: { error: { errors: [{ reason: "insufficientPermissions" }] } } }
  });
  assert.equal(scopeErr.code, "INSUFFICIENT_SCOPE");
});
