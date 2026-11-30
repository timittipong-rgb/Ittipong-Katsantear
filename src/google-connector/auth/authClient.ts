import { google, type Auth } from "googleapis";
import {
  getActiveScopes,
  GOOGLE_EXPLICIT_SCOPES,
  type GoogleServiceName,
  type ScopeRegistryConfig
} from "../config/scopes";
import { GoogleApiModuleError } from "../utils/googleErrors";

export type GoogleAuthMode = "oauth2" | "service_account";

export interface AuthClientOptions {
  mode?: GoogleAuthMode;
  services?: GoogleServiceName[];
  scopeConfig?: ScopeRegistryConfig;
  onTokensRefreshed?: (tokens: Auth.Credentials) => void | Promise<void>;
}

export interface AuthEnvironmentStatus {
  authMode: GoogleAuthMode;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasRedirectUri: boolean;
  hasRefreshToken: boolean;
  hasServiceAccountCreds: boolean;
  ready: boolean;
}

export function getAuthEnvironmentStatus(): AuthEnvironmentStatus {
  const authMode: GoogleAuthMode =
    process.env.GOOGLE_AUTH_MODE === "service_account" ? "service_account" : "oauth2";
  const hasClientId = Boolean(process.env.GOOGLE_CLIENT_ID);
  const hasClientSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET);
  const hasRedirectUri = Boolean(process.env.GOOGLE_REDIRECT_URI);
  const hasRefreshToken = Boolean(process.env.GOOGLE_REFRESH_TOKEN);
  const hasServiceAccountCreds = Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS
  );

  const ready =
    authMode === "oauth2"
      ? hasClientId && hasClientSecret && hasRefreshToken
      : hasServiceAccountCreds;

  return {
    authMode,
    hasClientId,
    hasClientSecret,
    hasRedirectUri,
    hasRefreshToken,
    hasServiceAccountCreds,
    ready
  };
}

export function createOAuth2ClientFromEnv(
  onTokensRefreshed?: (tokens: Auth.Credentials) => void | Promise<void>
): Auth.OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret) {
    throw new GoogleApiModuleError({
      code: "AUTH_EXPIRED",
      statusCode: 401,
      message: "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in environment variables."
    });
  }

  const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  if (refreshToken) {
    client.setCredentials({ refresh_token: refreshToken });
  }

  if (onTokensRefreshed) {
    client.on("tokens", (tokens) => {
      void onTokensRefreshed(tokens);
    });
  }

  return client;
}

export function generateOAuthConsentUrl(options?: {
  services?: GoogleServiceName[];
  scopeConfig?: ScopeRegistryConfig;
  state?: string;
}): string {
  const client = createOAuth2ClientFromEnv();
  const scopes = getActiveScopes(options?.services, options?.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES);
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
    state: options?.state
  });
}

export async function exchangeCodeForTokens(code: string): Promise<Auth.Credentials> {
  const client = createOAuth2ClientFromEnv();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  return tokens;
}

export function createAuthenticatedGoogleAuth(options: AuthClientOptions = {}) {
  const mode: GoogleAuthMode =
    options.mode ?? (process.env.GOOGLE_AUTH_MODE === "service_account" ? "service_account" : "oauth2");
  const scopes = getActiveScopes(options.services, options.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES);

  if (scopes.length === 0) {
    throw new GoogleApiModuleError({
      code: "SCOPE_DISABLED",
      statusCode: 403,
      message: "No active explicit scopes enabled in ScopeRegistryConfig."
    });
  }

  if (mode === "service_account") {
    const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!rawJson && !keyFile) {
      throw new GoogleApiModuleError({
        code: "AUTH_EXPIRED",
        statusCode: 401,
        message: "Missing GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS in environment variables."
      });
    }

    const credentials = rawJson ? (JSON.parse(rawJson) as Record<string, unknown>) : undefined;
    const subject = process.env.GOOGLE_IMPERSONATE_SUBJECT || undefined;

    return new google.auth.GoogleAuth({
      credentials,
      keyFile: credentials ? undefined : keyFile,
      scopes,
      clientOptions: subject ? { subject } : undefined
    });
  }

  const oauthClient = createOAuth2ClientFromEnv(options.onTokensRefreshed);
  if (!process.env.GOOGLE_REFRESH_TOKEN) {
    throw new GoogleApiModuleError({
      code: "AUTH_EXPIRED",
      statusCode: 401,
      message: "Missing GOOGLE_REFRESH_TOKEN in environment variables for OAuth 2.0 mode."
    });
  }
  return oauthClient;
}
