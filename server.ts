import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import type { Content } from "@google/genai";
import { runAgentOrchestrator, type AgentRunMode } from "./src/server/geminiAgent";
import { executeExternalHttp } from "./src/server/httpExecutor";
import { getAuthEnvironmentStatus } from "./src/google-connector/auth/authClient";
import {
  getActiveScopes,
  getScopeComplianceWarnings,
  GOOGLE_EXPLICIT_SCOPES,
  type ScopeRegistryConfig
} from "./src/google-connector/config/scopes";
import { listGmailMessages } from "./src/google-connector/services/gmailService";
import { listDriveFiles } from "./src/google-connector/services/driveService";
import { listUpcomingCalendarEvents } from "./src/google-connector/services/calendarService";
import { readSpreadsheetRange } from "./src/google-connector/services/sheetsService";
import { GoogleApiModuleError } from "./src/google-connector/utils/googleErrors";
import type { ConnectorDefinition } from "./src/core/connectors/registry";
import type { VirtualFSState } from "./src/core/sandbox/virtualFs";
import type { WorkspaceEnvironment } from "./src/core/workspace/types";

const GOOGLE_CONNECTOR_FILES = [
  ".env.example",
  "src/google-connector/config/scopes.ts",
  "src/google-connector/utils/googleErrors.ts",
  "src/google-connector/auth/authClient.ts",
  "src/google-connector/services/serviceFactory.ts",
  "src/google-connector/services/gmailService.ts",
  "src/google-connector/services/driveService.ts",
  "src/google-connector/services/calendarService.ts",
  "src/google-connector/services/sheetsService.ts",
  "src/google-connector/index.ts"
];

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "2mb" }));

  app.post("/api/agent", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const send = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const body = req.body as {
        mode?: AgentRunMode;
        messages?: Content[];
        sandboxState: VirtualFSState;
        environment?: WorkspaceEnvironment | null;
        connectors?: ConnectorDefinition[];
      };

      await runAgentOrchestrator({
        mode: body.mode || "PHASE_1",
        messages: body.messages || [],
        sandboxState: body.sandboxState,
        environment: body.environment ?? null,
        connectors: body.connectors || [],
        onEvent: (event) => send(event)
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Agent execution error";
      send({ type: "error", data: { message } });
    } finally {
      res.end();
    }
  });

  app.post("/api/http-dispatch", async (req, res) => {
    const body = req.body as {
      connectorId?: string;
      url?: string;
      method?: string;
      headers?: Record<string, string>;
      payload?: unknown;
      timeout_ms?: number;
      authHeaderName?: string;
      authSecretRef?: string;
    };

    if (!body.url) {
      res.status(400).json({ error: "Missing url" });
      return;
    }

    const log = await executeExternalHttp({
      connectorId: body.connectorId || "manual_http_dispatch",
      endpointUrl: body.url,
      method: body.method || "POST",
      payload: body.payload,
      extraHeaders: body.headers,
      authHeaderName: body.authHeaderName,
      authSecretRef: body.authSecretRef,
      timeoutMs: body.timeout_ms
    });

    res.json(log);
  });

  app.get("/api/google-connector/bundle", (_req, res) => {
    const files = GOOGLE_CONNECTOR_FILES.map((relPath) => {
      const abs = path.resolve(process.cwd(), relPath);
      const content = fs.existsSync(abs) ? fs.readFileSync(abs, "utf-8") : "";
      return { file_path: relPath, content };
    });

    res.json({
      envStatus: getAuthEnvironmentStatus(),
      defaultScopes: GOOGLE_EXPLICIT_SCOPES,
      activeScopes: getActiveScopes(undefined, GOOGLE_EXPLICIT_SCOPES),
      warnings: getScopeComplianceWarnings(GOOGLE_EXPLICIT_SCOPES),
      files
    });
  });

  app.post("/api/google-connector/audit", (req, res) => {
    try {
      const scopeConfig = (req.body?.scopeConfig as ScopeRegistryConfig) || GOOGLE_EXPLICIT_SCOPES;
      const activeScopes = getActiveScopes(undefined, scopeConfig);
      const warnings = getScopeComplianceWarnings(scopeConfig);
      res.json({
        ok: true,
        activeScopes,
        warnings,
        envStatus: getAuthEnvironmentStatus()
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Invalid scope configuration"
      });
    }
  });

  app.post("/api/google-connector/execute", async (req, res) => {
    try {
      const body = req.body as {
        action?: "gmail.list" | "drive.list" | "calendar.list" | "sheets.read";
        scopeConfig?: ScopeRegistryConfig;
        params?: Record<string, string>;
      };
      const scopeConfig = body.scopeConfig || GOOGLE_EXPLICIT_SCOPES;
      const params = body.params || {};

      if (body.action === "gmail.list") {
        const data = await listGmailMessages({ query: params.query || undefined, maxResults: 10 }, { scopeConfig });
        res.json({ ok: true, data });
        return;
      }
      if (body.action === "drive.list") {
        const data = await listDriveFiles({ query: params.query || undefined, pageSize: 10 }, { scopeConfig });
        res.json({ ok: true, data });
        return;
      }
      if (body.action === "calendar.list") {
        const data = await listUpcomingCalendarEvents(
          { calendarId: params.calendarId || "primary", maxResults: 10 },
          { scopeConfig }
        );
        res.json({ ok: true, data });
        return;
      }
      if (body.action === "sheets.read") {
        if (!params.spreadsheetId || !params.range) {
          res.status(400).json({ ok: false, code: "BAD_REQUEST", error: "spreadsheetId and range are required" });
          return;
        }
        const data = await readSpreadsheetRange(
          { spreadsheetId: params.spreadsheetId, range: params.range },
          { scopeConfig }
        );
        res.json({ ok: true, data });
        return;
      }

      res.status(400).json({ ok: false, code: "BAD_REQUEST", error: "Unsupported Google API action" });
    } catch (err) {
      if (err instanceof GoogleApiModuleError) {
        res.status(err.statusCode || 500).json({
          ok: false,
          code: err.code,
          error: err.message
        });
        return;
      }
      res.status(500).json({
        ok: false,
        code: "API_ERROR",
        error: err instanceof Error ? err.message : "Google API execution failed"
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
