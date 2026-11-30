import { GOOGLE_EXPLICIT_SCOPES, isScopeEnabled } from "../config/scopes";
import { assertRequiredScope, withGoogleRetry } from "../utils/googleErrors";
import { createGmailClient, type ServiceContext } from "./serviceFactory";

export async function listGmailMessages(
  params: { query?: string; maxResults?: number } = {},
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/gmail.readonly", scopeConfig),
    "gmail.readonly"
  );
  const gmail = createGmailClient(ctx);
  return withGoogleRetry(async () => {
    const res = await gmail.users.messages.list({
      userId: "me",
      q: params.query,
      maxResults: params.maxResults ?? 10
    });
    return res.data.messages ?? [];
  });
}

export async function readGmailMessage(messageId: string, ctx: ServiceContext = {}) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/gmail.readonly", scopeConfig),
    "gmail.readonly"
  );
  const gmail = createGmailClient(ctx);
  return withGoogleRetry(async () => {
    const res = await gmail.users.messages.get({
      userId: "me",
      id: messageId,
      format: "metadata",
      metadataHeaders: ["Subject", "From", "Date"]
    });
    return res.data;
  });
}

export async function sendGmailMessage(
  params: { to: string; subject: string; bodyText: string },
  ctx: ServiceContext = {}
) {
  const scopeConfig = ctx.scopeConfig ?? GOOGLE_EXPLICIT_SCOPES;
  assertRequiredScope(
    isScopeEnabled("https://www.googleapis.com/auth/gmail.send", scopeConfig),
    "gmail.send"
  );
  const gmail = createGmailClient(ctx);
  const mime = [
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    params.bodyText
  ].join("\r\n");

  const encoded = Buffer.from(mime, "utf-8").toString("base64url");
  return withGoogleRetry(async () => {
    const res = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw: encoded }
    });
    return res.data;
  });
}
