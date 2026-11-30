import { GOOGLE_EXPLICIT_SCOPES, isScopeEnabled } from "../config/scopes";
import { assertRequiredScope, withGoogleRetry } from "../utils/googleErrors";
import { createSheetsClient, type ServiceContext } from "./serviceFactory";

export async function readSpreadsheetRange(
  params: { spreadsheetId: string; range: string },
  ctx: ServiceContext = {}
) {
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
  const sheets = createSheetsClient(ctx);
  return withGoogleRetry(async () => {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: params.spreadsheetId,
      range: params.range
    });
    return res.data.values ?? [];
  });
}

export async function appendSpreadsheetRows(
  params: { spreadsheetId: string; range: string; values: Array<Array<string | number | boolean>> },
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/spreadsheets", scopeConfig),
    "spreadsheets"
  );
  const sheets = createSheetsClient(ctx);
  return withGoogleRetry(async () => {
    const res = await sheets.spreadsheets.values.append({
      spreadsheetId: params.spreadsheetId,
      range: params.range,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: params.values }
    });
    return res.data;
  });
}
