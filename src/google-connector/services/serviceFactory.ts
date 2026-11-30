import { google } from "googleapis";
import { createAuthenticatedGoogleAuth, type AuthClientOptions } from "../auth/authClient";
import { GOOGLE_EXPLICIT_SCOPES, isScopeEnabled, type ScopeRegistryConfig } from "../config/scopes";
import { assertRequiredScope } from "../utils/googleErrors";

export interface ServiceContext {
  authOptions?: AuthClientOptions;
  scopeConfig?: ScopeRegistryConfig;
}

export function createGmailClient(ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.send"
      ],
      scopeConfig
    ),
    "gmail.readonly or gmail.send"
  );
  const auth = createAuthenticatedGoogleAuth({
    ...ctx.authOptions,
    services: ["gmail"],
    scopeConfig
  });
  return google.gmail({ version: "v1", auth });
}

export function createDriveClient(ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/drive.file",
        "https://www.googleapis.com/auth/drive.readonly"
      ],
      scopeConfig
    ),
    "drive.file or drive.readonly"
  );
  const auth = createAuthenticatedGoogleAuth({
    ...ctx.authOptions,
    services: ["drive"],
    scopeConfig
  });
  return google.drive({ version: "v3", auth });
}

export function createCalendarClient(ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/calendar.readonly",
        "https://www.googleapis.com/auth/calendar.events"
      ],
      scopeConfig
    ),
    "calendar.readonly or calendar.events"
  );
  const auth = createAuthenticatedGoogleAuth({
    ...ctx.authOptions,
    services: ["calendar"],
    scopeConfig
  });
  return google.calendar({ version: "v3", auth });
}

export function createSheetsClient(ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled(
      [
        "https://www.googleapis.com/auth/spreadsheets.readonly",
        "https://www.googleapis.com/auth/spreadsheets"
      ],
      scopeConfig
    ),
    "spreadsheets.readonly or spreadsheets"
  );
  const auth = createAuthenticatedGoogleAuth({
    ...ctx.authOptions,
    services: ["sheets"],
    scopeConfig
  });
  return google.sheets({ version: "v4", auth });
}
