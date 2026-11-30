import crypto from "node:crypto";
import type { ConnectorDefinition } from "../core/connectors/registry";
import type { ConnectorExecutionLog } from "../core/workspace/types";

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === "localhost" || lower === "127.0.0.1" || lower === "::1") return true;
  if (/^10\./.test(lower) || /^192\.168\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (lower.startsWith("169.254.")) return true;
  return false;
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    safe[k] =
      lk.includes("auth") || lk.includes("key") || lk.includes("token") || lk.includes("secret")
        ? "[REDACTED]"
        : v;
  }
  return safe;
}

export async function executeExternalHttp(params: {
  connectorId: string;
  endpointUrl: string;
  method: string;
  payload?: unknown;
  extraHeaders?: Record<string, string>;
  authHeaderName?: string;
  authSecretRef?: string;
  timeoutMs?: number;
  maxRetries?: number;
}): Promise<ConnectorExecutionLog> {
  const started = Date.now();
  const allowPrivate = process.env.CONNECTOR_ALLOW_PRIVATE_NETWORK === "true";
  const method = (params.method || "POST").toUpperCase();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(params.extraHeaders || {})
  };

  if (params.authHeaderName && params.authSecretRef) {
    const secret = process.env[params.authSecretRef];
    if (secret) {
      headers[params.authHeaderName] = secret;
    }
  }

  try {
    const parsed = new URL(params.endpointUrl);
    if (!allowPrivate && (parsed.protocol !== "https:" || isPrivateHostname(parsed.hostname))) {
      throw new Error(
        "Blocked URL: only public HTTPS endpoints are permitted unless CONNECTOR_ALLOW_PRIVATE_NETWORK=true"
      );
    }
  } catch (err) {
    return {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      connector_id: params.connectorId,
      method,
      endpoint_url: params.endpointUrl,
      status_code: null,
      duration_ms: Date.now() - started,
      success: false,
      request_headers: redactHeaders(headers),
      request_payload: params.payload ?? null,
      response_body: "",
      error: err instanceof Error ? err.message : "Invalid endpoint URL"
    };
  }

  const maxRetries = params.maxRetries ?? 1;
  let lastError = "";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), params.timeoutMs || 10000);

    try {
      const res = await fetch(params.endpointUrl, {
        method,
        headers,
        body:
          method === "GET" || method === "HEAD"
            ? undefined
            : typeof params.payload === "string"
              ? params.payload
              : JSON.stringify(params.payload ?? {}),
        signal: controller.signal
      });
      clearTimeout(timeout);

      const rawText = await res.text();
      const truncated = rawText.length > 16000 ? rawText.slice(0, 16000) + "...[TRUNCATED]" : rawText;

      return {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        connector_id: params.connectorId,
        method,
        endpoint_url: params.endpointUrl,
        status_code: res.status,
        duration_ms: Date.now() - started,
        success: res.ok,
        request_headers: redactHeaders(headers),
        request_payload: params.payload ?? null,
        response_body: truncated,
        error: res.ok ? undefined : `HTTP ${res.status}`
      };
    } catch (err) {
      clearTimeout(timeout);
      lastError = err instanceof Error ? err.message : "Network error";
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }

  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    connector_id: params.connectorId,
    method,
    endpoint_url: params.endpointUrl,
    status_code: null,
    duration_ms: Date.now() - started,
    success: false,
    request_headers: redactHeaders(headers),
    request_payload: params.payload ?? null,
    response_body: "",
    error: lastError
  };
}

export async function invokeRegisteredConnector(
  connector: ConnectorDefinition,
  payload: Record<string, unknown>,
  extraHeaders: Record<string, string> = {}
): Promise<ConnectorExecutionLog> {
  return executeExternalHttp({
    connectorId: connector.connector_id,
    endpointUrl: connector.endpoint_url,
    method: connector.method,
    payload,
    extraHeaders,
    authHeaderName: connector.auth_header_name,
    authSecretRef: connector.auth_secret_ref,
    timeoutMs: connector.timeout_ms
  });
}
