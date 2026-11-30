import crypto from "node:crypto";
import { GoogleGenAI, FunctionCallingConfigMode, type Content } from "@google/genai";
import { ARCHITECT_SYSTEM_PROMPT } from "../core/agent/systemPrompt";
import type { ConnectorDefinition } from "../core/connectors/registry";
import {
  fsDelete,
  fsList,
  fsMkdir,
  fsRead,
  fsWrite,
  setEnvVar,
  type VirtualFSState,
  type VirtualNode
} from "../core/sandbox/virtualFs";
import { executeShellCommand } from "../core/sandbox/shellEngine";
import type {
  ConnectorExecutionLog,
  TerminalLogEntry,
  WorkspaceEnvironment
} from "../core/workspace/types";
import { BUILT_IN_FUNCTION_DECLARATIONS, toGeminiConnectorDeclarations } from "./geminiTools";
import { invokeRegisteredConnector } from "./httpExecutor";

export type AgentRunMode = "PHASE_1" | "PHASE_2" | "FULL_AUTONOMY";

export interface AgentStreamEvent {
  type: "status" | "tool_call" | "tool_result" | "terminal_log" | "connector_log" | "workspace_sync" | "final" | "error";
  data: unknown;
}

const MODEL_NAME = "gemini-4-hydrogen";

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to run the AI Architect agent."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}

export async function runAgentOrchestrator(params: {
  mode: AgentRunMode;
  messages: Content[];
  sandboxState: VirtualFSState;
  environment: WorkspaceEnvironment | null;
  connectors: ConnectorDefinition[];
  onEvent: (event: AgentStreamEvent) => void;
}) {
  const ai = createGeminiClient();
  const { mode, connectors, onEvent } = params;
  let currentFs = params.sandboxState;
  let currentEnv = params.environment;
  const history: Content[] = [...params.messages];

  const activeConnectorsSummary = connectors
    .filter((c) => c.enabled)
    .map((c) => ({
      connector_id: c.connector_id,
      protocol: c.protocol,
      method: c.method,
      description: c.description
    }));

  if (mode === "PHASE_1") {
    onEvent({
      type: "status",
      data: { message: "Designing architecture blueprint and execution manifest (Phase 1)...", step: 1, total: 1 }
    });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [
        ...history,
        {
          role: "user",
          parts: [
            {
              text: `[Workspace Context]\ncwd=${currentFs.cwd}\nactive_connectors=${JSON.stringify(activeConnectorsSummary)}\nexisting_files=${JSON.stringify(Object.keys(currentFs.files))}\n\nExecute PHASE 1 ONLY. Do NOT call any tools. Deliver the 5-step architecture blueprint, ready-to-use system prompt, schema, and Single-Gate Execution Manifest.`
            }
          ]
        }
      ],
      config: {
        systemInstruction: ARCHITECT_SYSTEM_PROMPT,
        toolConfig: {
          functionCallingConfig: { mode: FunctionCallingConfigMode.NONE }
        }
      }
    });

    const text = response.text || "";
    onEvent({
      type: "final",
      data: {
        mode,
        text,
        awaitingApproval: true,
        sandboxState: currentFs,
        environment: currentEnv
      }
    });
    return;
  }

  const maxSteps = Number(process.env.MAX_AGENT_LOOP_STEPS || 15);
  const allTools = [...BUILT_IN_FUNCTION_DECLARATIONS, ...toGeminiConnectorDeclarations(connectors)];
  const seenSignatures = new Map<string, number>();

  const gatePrompt =
    mode === "PHASE_2"
      ? `[SYSTEM GATE APPROVED]\ncwd=${currentFs.cwd}\nactive_connectors=${JSON.stringify(activeConnectorsSummary)}\nThe user approved the single gate. Execute PHASE 2 continuously: provision the environment, save all blueprint artifacts (such as /config/system_prompt.md, /config/workflow_spec.json, /config/tool_declarations.json, /config/.env.example), run any verification commands in terminal_exec, and invoke external connectors if requested until complete.`
      : `[FULL AUTONOMY MODE: ON]\ncwd=${currentFs.cwd}\nactive_connectors=${JSON.stringify(activeConnectorsSummary)}\nAnalyze the goal briefly, then autonomously write files, execute sandbox terminal commands, update environment variables, and invoke enabled connectors until complete.`;

  history.push({
    role: "user",
    parts: [{ text: gatePrompt }]
  });

  let finalText = "";

  for (let step = 1; step <= maxSteps; step++) {
    onEvent({
      type: "status",
      data: { message: `Autonomous execution step ${step} of ${maxSteps}...`, step, total: maxSteps }
    });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: history,
      config: {
        systemInstruction: ARCHITECT_SYSTEM_PROMPT,
        tools: [{ functionDeclarations: allTools }],
        toolConfig: {
          functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO }
        }
      }
    });

    const candidateContent = response.candidates?.[0]?.content;
    if (candidateContent) {
      history.push(candidateContent);
    }

    const calls = response.functionCalls || [];
    if (calls.length === 0) {
      finalText = response.text || "Autonomous execution completed.";
      break;
    }

    const functionResponseParts = [];
    for (const call of calls) {
      const name = call.name || "";
      const args = (call.args as Record<string, unknown>) || {};
      const signature = `${name}:${JSON.stringify(args)}`;
      const seenCount = (seenSignatures.get(signature) || 0) + 1;
      seenSignatures.set(signature, seenCount);

      if (seenCount > 2) {
        throw new Error(`Loop guard triggered on repeated identical call: ${name}`);
      }

      onEvent({ type: "tool_call", data: { name, args } });

      let toolResult: Record<string, unknown> = { ok: false, error: `Unknown tool: ${name}` };

      if (name === "provision_environment") {
        const folders = Array.isArray(args.folders) ? args.folders.map(String) : [];
        for (const folder of folders) {
          const normalized = folder.startsWith("/") ? folder : `/${folder}`;
          const mk = fsMkdir(currentFs, normalized);
          if (mk.result.ok) {
            currentFs = mk.state;
          }
        }
        const envVars = Array.isArray(args.env_variables)
          ? (args.env_variables as WorkspaceEnvironment["env_variables"])
          : [];
        for (const ev of envVars) {
          currentFs = setEnvVar(currentFs, ev.key, ev.default_value ?? "", Boolean(ev.is_secret));
        }
        currentEnv = {
          project_name: String(args.project_name || "architect-workspace"),
          runtime_target: String(args.runtime_target || "nodejs"),
          folders,
          env_variables: envVars,
          provisioned_at: new Date().toISOString()
        };
        toolResult = { ok: true, status: "provisioned", environment: currentEnv };
      } else if (name === "save_workspace_artifact") {
        const rawPath = String(args.file_path || "/config/artifact.txt");
        const path = rawPath.startsWith("/") ? rawPath : `/config/${rawPath}`;
        const category = (String(args.category || "config") as VirtualNode["category"]);
        const written = fsWrite(currentFs, path, String(args.content ?? ""), false, category);
        currentFs = written.state;
        toolResult = written.result;
      } else if (name === "fs_write") {
        const written = fsWrite(
          currentFs,
          String(args.path || "/workspace/untitled.txt"),
          String(args.content ?? ""),
          Boolean(args.append)
        );
        currentFs = written.state;
        toolResult = written.result;
      } else if (name === "fs_read") {
        toolResult = fsRead(currentFs, String(args.path || ""));
      } else if (name === "fs_delete") {
        const deleted = fsDelete(currentFs, String(args.path || ""));
        currentFs = deleted.state;
        toolResult = deleted.result;
      } else if (name === "fs_list") {
        toolResult = fsList(currentFs, String(args.path || "/"));
      } else if (name === "set_env_var") {
        currentFs = setEnvVar(
          currentFs,
          String(args.key),
          String(args.value ?? ""),
          Boolean(args.is_secret)
        );
        toolResult = { ok: true, key: String(args.key) };
      } else if (name === "terminal_exec") {
        const cmd = String(args.command || "");
        const exec = executeShellCommand(
          currentFs,
          cmd,
          typeof args.cwd === "string" ? args.cwd : undefined
        );
        currentFs = exec.state;
        toolResult = exec.result as unknown as Record<string, unknown>;
        const logEntry: TerminalLogEntry = {
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          source: "agent",
          command: cmd,
          stdout: exec.result.stdout,
          stderr: exec.result.stderr,
          exit_code: exec.result.exit_code
        };
        onEvent({ type: "terminal_log", data: logEntry });
      } else if (name === "invoke_external_connector" || name.startsWith("connector_")) {
        const connectorId = name.startsWith("connector_")
          ? name.replace(/^connector_/, "")
          : String(args.connector_id || "");
        const connector = connectors.find((c) => c.connector_id === connectorId && c.enabled);
        if (!connector) {
          toolResult = { ok: false, error: `Connector '${connectorId}' not found or disabled.` };
        } else {
          let payload: Record<string, unknown> = args;
          if (name === "invoke_external_connector") {
            try {
              payload = args.payload_json
                ? (JSON.parse(String(args.payload_json)) as Record<string, unknown>)
                : {};
            } catch {
              payload = { raw: String(args.payload_json ?? "") };
            }
          }
          const log = await invokeRegisteredConnector(connector, payload);
          const logLine = JSON.stringify(log) + "\n";
          currentFs = fsWrite(currentFs, "/logs/http_dispatch.log", logLine, true, "config").state;
          onEvent({ type: "connector_log", data: log });
          toolResult = {
            ok: log.success,
            status_code: log.status_code,
            duration_ms: log.duration_ms,
            response_body: log.response_body,
            error: log.error
          };
        }
      }

      onEvent({ type: "tool_result", data: { name, result: toolResult } });
      onEvent({
        type: "workspace_sync",
        data: { sandboxState: currentFs, environment: currentEnv }
      });

      functionResponseParts.push({
        functionResponse: {
          name,
          response: toolResult
        }
      });
    }

    history.push({ role: "user", parts: functionResponseParts });
  }

  onEvent({
    type: "final",
    data: {
      mode,
      text: finalText || "Execution loop finished.",
      awaitingApproval: false,
      sandboxState: currentFs,
      environment: currentEnv
    }
  });
}
