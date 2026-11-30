export type ScopeClassification = "NON_SENSITIVE" | "SENSITIVE" | "RESTRICTED";
export type GoogleServiceName = "gmail" | "drive" | "calendar" | "sheets";

export interface ExplicitScopeRule {
  scope: string;
  enabled: boolean;
  classification: ScopeClassification;
  description: string;
}

export type ScopeRegistryConfig = Record<GoogleServiceName, ExplicitScopeRule[]>;

export const GOOGLE_EXPLICIT_SCOPES: ScopeRegistryConfig = {
  gmail: [
    {
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      enabled: true,
      classification: "RESTRICTED",
      description: "Read Gmail messages and metadata"
    },
    {
      scope: "https://www.googleapis.com/auth/gmail.send",
      enabled: false,
      classification: "RESTRICTED",
      description: "Send emails via Gmail API"
    }
  ],
  drive: [
    {
      scope: "https://www.googleapis.com/auth/drive.file",
      enabled: true,
      classification: "NON_SENSITIVE",
      description: "Access files created or opened by this app (least privilege)"
    },
    {
      scope: "https://www.googleapis.com/auth/drive.readonly",
      enabled: false,
      classification: "RESTRICTED",
      description: "Read-only access to all files in Google Drive"
    }
  ],
  calendar: [
    {
      scope: "https://www.googleapis.com/auth/calendar.readonly",
      enabled: true,
      classification: "SENSITIVE",
      description: "Read Google Calendar events"
    },
    {
      scope: "https://www.googleapis.com/auth/calendar.events",
      enabled: false,
      classification: "SENSITIVE",
      description: "Create and edit Google Calendar events"
    }
  ],
  sheets: [
    {
      scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
      enabled: true,
      classification: "SENSITIVE",
      description: "Read Google Sheets data"
    },
    {
      scope: "https://www.googleapis.com/auth/spreadsheets",
      enabled: false,
      classification: "SENSITIVE",
      description: "Read and write Google Sheets data"
    }
  ]
};

export function getActiveScopes(
  services?: GoogleServiceName[],
  config: ScopeRegistryConfig = GOOGLE_EXPLICIT_SCOPES
): string[] {
  const targetServices = services ?? (Object.keys(config) as GoogleServiceName[]);
  const scopes = new Set<string>();
  for (const svc of targetServices) {
    for (const rule of config[svc] || []) {
      if (rule.enabled) {
        if (rule.scope.includes("*")) {
          throw new Error(`Wildcard scopes are forbidden: ${rule.scope}`);
        }
        scopes.add(rule.scope);
      }
    }
  }
  return Array.from(scopes);
}

export function isScopeEnabled(
  requiredScopes: string | string[],
  config: ScopeRegistryConfig = GOOGLE_EXPLICIT_SCOPES
): boolean {
  const active = new Set(getActiveScopes(undefined, config));
  const candidates = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];
  return candidates.some((s) => active.has(s));
}

export interface ScopeComplianceWarning {
  service: GoogleServiceName;
  scope: string;
  classification: ScopeClassification;
  guidance: string;
}

export function getScopeComplianceWarnings(
  config: ScopeRegistryConfig = GOOGLE_EXPLICIT_SCOPES
): ScopeComplianceWarning[] {
  const warnings: ScopeComplianceWarning[] = [];
  for (const [service, rules] of Object.entries(config) as Array<[GoogleServiceName, ExplicitScopeRule[]]>) {
    for (const rule of rules) {
      if (rule.enabled && rule.classification !== "NON_SENSITIVE") {
        warnings.push({
          service,
          scope: rule.scope,
          classification: rule.classification,
          guidance:
            rule.classification === "RESTRICTED"
              ? "Restricted scope: requires exact registration in Google Cloud Console OAuth Consent Screen, App Verification, and CASA security assessment for external production users."
              : "Sensitive scope: must be declared in Google Cloud Console OAuth Consent Screen and pass App Verification before publishing beyond Testing mode (7-day refresh token limit in Testing)."
        });
      }
    }
  }
  return warnings;
}
