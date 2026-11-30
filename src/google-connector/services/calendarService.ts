import { GOOGLE_EXPLICIT_SCOPES, isScopeEnabled } from "../config/scopes";
import { assertRequiredScope, withGoogleRetry } from "../utils/googleErrors";
import { createCalendarClient, type ServiceContext } from "./serviceFactory";

export async function listUpcomingCalendarEvents(
  params: { calendarId?: string; maxResults?: number; timeMinIso?: string } = {},
  ctx: ServiceContext = {}
) {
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
  const calendar = createCalendarClient(ctx);
  return withGoogleRetry(async () => {
    const res = await calendar.events.list({
      calendarId: params.calendarId ?? "primary",
      timeMin: params.timeMinIso ?? new Date().toISOString(),
      maxResults: params.maxResults ?? 10,
      singleEvents: true,
      orderBy: "startTime"
    });
    return res.data.items ?? [];
  });
}

export async function createCalendarEvent(
  params: {
    calendarId?: string;
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
  },
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/calendar.events", scopeConfig),
    "calendar.events"
  );
  const calendar = createCalendarClient(ctx);
  return withGoogleRetry(async () => {
    const res = await calendar.events.insert({
      calendarId: params.calendarId ?? "primary",
      requestBody: {
        summary: params.summary,
        description: params.description,
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso }
      }
    });
    return res.data;
  });
}
