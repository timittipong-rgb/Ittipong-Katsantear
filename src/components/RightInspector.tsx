import React, { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import type { ConnectorExecutionLog, TerminalLogEntry } from "../core/workspace/types";
import type { VirtualFSState } from "../core/sandbox/virtualFs";
import type { ConnectorDefinition } from "../core/connectors/registry";
import { buildConnectorDeclarationsPreview } from "../core/connectors/registry";
import {
  getActiveScopes,
  getScopeComplianceWarnings,
  type ScopeRegistryConfig
} from "../google-connector/config/scopes";
import type { AuthEnvironmentStatus } from "../google-connector/auth/authClient";

export type RightInspectorTab = "files" | "terminal" | "logs" | "compliance";

interface RightInspectorProps {
  activeTab: RightInspectorTab;
  onTabChange: (tab: RightInspectorTab) => void;
  fsState: VirtualFSState;
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onUpdateFileContent: (path: string, content: string) => void;
  onDownloadFile: (path: string, content: string) => void;
  googleFiles: Array<{ file_path: string; content: string }>;
  googleScopes: ScopeRegistryConfig;
  googleEnvStatus: AuthEnvironmentStatus | null;
  connectors: ConnectorDefinition[];
  terminalLogs: TerminalLogEntry[];
  onRunTerminalCommand: (command: string) => void;
  onClearTerminal: () => void;
  connectorLogs: ConnectorExecutionLog[];
  onDispatchConnector: (connector: ConnectorDefinition, payload: Record<string, unknown>) => Promise<void>;
}

export function RightInspector({
  activeTab,
  onTabChange,
  fsState,
  selectedFilePath,
  onSelectFile,
  onUpdateFileContent,
  onDownloadFile,
  googleFiles,
  googleScopes,
  googleEnvStatus,
  connectors,
  terminalLogs,
  onRunTerminalCommand,
  onClearTerminal,
  connectorLogs,
  onDispatchConnector
}: RightInspectorProps) {
  const [cmdInput, setCmdInput] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dispatchConnectorId, setDispatchConnectorId] = useState(connectors[0]?.connector_id || "");
  const [dispatchPayloadText, setDispatchPayloadText] = useState('{\n  "event": "manual_test",\n  "message": "hello"\n}');
  const [dispatchError, setDispatchError] = useState("");
  const [googleAction, setGoogleAction] = useState<"gmail.list" | "drive.list" | "calendar.list" | "sheets.read">("drive.list");
  const [googleParamA, setGoogleParamA] = useState("");
  const [googleParamB, setGoogleParamB] = useState("Sheet1!A1:D10");
  const [googleTestResult, setGoogleTestResult] = useState<string | null>(null);
  const [googleTestBusy, setGoogleTestBusy] = useState(false);

  const handleManualDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatchError("");
    const target = connectors.find((c) => c.connector_id === dispatchConnectorId) || connectors[0];
    if (!target) {
      setDispatchError("No connector available.");
      return;
    }
    try {
      const parsed = JSON.parse(dispatchPayloadText) as Record<string, unknown>;
      await onDispatchConnector(target, parsed);
    } catch {
      setDispatchError("Payload must be valid JSON.");
    }
  };

  const handleRunGoogleApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setGoogleTestBusy(true);
    setGoogleTestResult(null);
    try {
      const params: Record<string, string> =
        googleAction === "sheets.read"
          ? { spreadsheetId: googleParamA.trim(), range: googleParamB.trim() }
          : googleAction === "calendar.list"
            ? { calendarId: googleParamA.trim() || "primary" }
            : { query: googleParamA.trim() };
      const res = await fetch("/api/google-connector/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: googleAction, scopeConfig: googleScopes, params })
      });
      const json = await res.json();
      setGoogleTestResult(JSON.stringify(json, null, 2));
    } catch (err) {
      setGoogleTestResult(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Request failed" }, null, 2)
      );
    } finally {
      setGoogleTestBusy(false);
    }
  };

  const virtualFilePaths = Object.keys(fsState.files).filter((p) => fsState.files[p].type === "file");
  const googleFileMatch = googleFiles.find((f) => f.file_path === selectedFilePath);
  const virtualFileMatch = fsState.files[selectedFilePath];

  const activeContent = googleFileMatch
    ? googleFileMatch.content
    : virtualFileMatch?.type === "file"
      ? virtualFileMatch.content ?? ""
      : JSON.stringify(buildConnectorDeclarationsPreview(connectors), null, 2);

  const activeLabel = googleFileMatch
    ? googleFileMatch.file_path
    : virtualFileMatch?.type === "file"
      ? selectedFilePath
      : "tool_declarations.preview.json";

  const isEditableVirtualFile = Boolean(!googleFileMatch && virtualFileMatch?.type === "file");

  const handleCopy = (label: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleTerminalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmdInput.trim();
    if (!trimmed) return;
    if (trimmed === "clear") {
      onClearTerminal();
    } else {
      onRunTerminalCommand(trimmed);
    }
    setCmdInput("");
  };

  const activeScopes = (() => {
    try {
      return getActiveScopes(undefined, googleScopes);
    } catch {
      return [];
    }
  })();

  const complianceWarnings = getScopeComplianceWarnings(googleScopes);

  return (
    <aside className="w-full lg:w-[440px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#0F141F] flex flex-col min-h-0">
      <div className="grid grid-cols-4 border-b border-slate-800 bg-[#0B0F17]">
        {(
          [
            { id: "files", label: "Code & Files" },
            { id: "terminal", label: "Terminal" },
            { id: "logs", label: "Logs" },
            { id: "compliance", label: "Compliance" }
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`py-3 px-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? "border-blue-500 text-slate-100 bg-[#0F141F]"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "files" && (
        <div className="flex-1 flex flex-col p-4 gap-3 min-h-0">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="inspector-file-select" className="sr-only">
              Select file to inspect
            </label>
            <select
              id="inspector-file-select"
              value={activeLabel}
              onChange={(e) => onSelectFile(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#0B0F17] border border-slate-700 text-xs font-mono text-slate-200"
            >
              <optgroup label="Virtual Sandbox Files">
                {virtualFilePaths.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Google APIs Connector (10 Files)">
                {googleFiles.map((f) => (
                  <option key={f.file_path} value={f.file_path}>
                    {f.file_path}
                  </option>
                ))}
              </optgroup>
              <option value="tool_declarations.preview.json">tool_declarations.preview.json</option>
            </select>

            <button
              type="button"
              onClick={() => handleCopy(activeLabel, activeContent)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              {copiedKey === activeLabel ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === activeLabel ? "Copied" : "Copy"}
            </button>

            <button
              type="button"
              aria-label={`Download ${activeLabel}`}
              onClick={() => onDownloadFile(activeLabel, activeContent)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>{isEditableVirtualFile ? "Editable virtual sandbox file" : "Read-only module source"}</span>
            <span className="font-mono tabular-nums">{activeContent.length} chars</span>
          </div>

          <textarea
            aria-label={`Editor for ${activeLabel}`}
            value={activeContent}
            readOnly={!isEditableVirtualFile}
            onChange={(e) => isEditableVirtualFile && onUpdateFileContent(activeLabel, e.target.value)}
            className="flex-1 w-full p-3 rounded-lg bg-[#0B0F17] border border-slate-800 font-mono text-xs text-slate-200 leading-relaxed resize-none focus:outline-none focus:border-blue-500 min-h-[260px]"
          />
        </div>
      )}

      {activeTab === "terminal" && (
        <div className="flex-1 flex flex-col bg-[#080B11] min-h-0 font-mono">
          <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-400">Simulated Shell (Virtual OS)</span>
            <button
              type="button"
              onClick={onClearTerminal}
              className="text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs min-h-[260px]">
            {terminalLogs.length === 0 ? (
              <div className="text-slate-500 space-y-1">
                <p>Virtual sandbox terminal ready. Supported commands:</p>
                <p className="text-slate-400">ls, cd, pwd, cat, mkdir, rm, echo, env, node, python, help, clear</p>
              </div>
            ) : (
              terminalLogs.map((entry) => (
                <div key={entry.id} className="pb-2.5 border-b border-slate-800/70 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>
                      [{entry.source.toUpperCase()}] {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span className={entry.exit_code === 0 ? "text-emerald-400" : "text-red-400"}>
                      exit {entry.exit_code}
                    </span>
                  </div>
                  <div className="text-amber-300">$ {entry.command}</div>
                  {entry.stdout && <pre className="text-slate-200 whitespace-pre-wrap">{entry.stdout}</pre>}
                  {entry.stderr && <pre className="text-red-400 whitespace-pre-wrap">{entry.stderr}</pre>}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleTerminalSubmit} className="p-3 border-t border-slate-800 flex items-center gap-2 text-xs">
            <span className="text-emerald-400 shrink-0">{fsState.cwd} $</span>
            <label htmlFor="terminal-command-input" className="sr-only">
              Terminal command
            </label>
            <input
              id="terminal-command-input"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="ls, cat, mkdir, echo, node, python, help..."
              className="flex-1 bg-transparent text-slate-100 placeholder:text-slate-600 focus:outline-none"
            />
          </form>
        </div>
      )}

      {activeTab === "logs" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs min-h-0">
          <form
            onSubmit={handleManualDispatch}
            className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2.5"
          >
            <div className="font-semibold text-slate-200">Manual HTTP / Webhook Dispatch</div>
            <div>
              <label htmlFor="dispatch-connector-select" className="block text-slate-400 mb-1">
                Target Connector
              </label>
              <select
                id="dispatch-connector-select"
                value={dispatchConnectorId}
                onChange={(e) => setDispatchConnectorId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-slate-100"
              >
                {connectors.map((c) => (
                  <option key={c.connector_id} value={c.connector_id}>
                    {c.connector_id} ({c.method})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dispatch-payload-input" className="block text-slate-400 mb-1">
                Custom JSON Payload
              </label>
              <textarea
                id="dispatch-payload-input"
                rows={4}
                value={dispatchPayloadText}
                onChange={(e) => setDispatchPayloadText(e.target.value)}
                className="w-full p-2 rounded bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>
            {dispatchError && <p className="text-red-400">{dispatchError}</p>}
            <button
              type="submit"
              className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium"
            >
              Send Dispatch
            </button>
          </form>

          {connectorLogs.length === 0 ? (
            <div className="p-4 rounded-lg border border-slate-800 bg-[#0B0F17] text-slate-400">
              No external HTTP or Webhook dispatches yet. Send a manual payload above or run an autonomous workflow.
            </div>
          ) : (
            connectorLogs.map((log) => (
              <div key={log.id} className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-slate-200">
                    {log.connector_id} · {log.method}
                  </span>
                  <span className={`font-mono tabular-nums ${log.success ? "text-emerald-400" : "text-red-400"}`}>
                    {log.status_code ?? "ERR"} · {log.duration_ms}ms
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-400 truncate">{log.endpoint_url}</div>
                <pre className="p-2 rounded bg-slate-950 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                  {log.error || log.response_body || "(empty response body)"}
                </pre>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "compliance" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs min-h-0">
          <section className="space-y-2">
            <h2 className="font-semibold text-slate-200">Google Cloud OAuth & Environment Readiness</h2>
            {googleEnvStatus ? (
              <div className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">GOOGLE_AUTH_MODE</span>
                  <span className="text-slate-200">{googleEnvStatus.authMode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">OAuth Client Credentials</span>
                  <span className={googleEnvStatus.hasClientId && googleEnvStatus.hasClientSecret ? "text-emerald-400" : "text-amber-400"}>
                    {googleEnvStatus.hasClientId && googleEnvStatus.hasClientSecret ? "Configured" : "Not Set"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Refresh Token</span>
                  <span className={googleEnvStatus.hasRefreshToken ? "text-emerald-400" : "text-amber-400"}>
                    {googleEnvStatus.hasRefreshToken ? "Configured" : "Not Set"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Service Account JSON</span>
                  <span className={googleEnvStatus.hasServiceAccountCreds ? "text-emerald-400" : "text-slate-400"}>
                    {googleEnvStatus.hasServiceAccountCreds ? "Configured" : "Not Set"}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-slate-400">Loading server environment status...</p>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-200">Active Explicit Scopes</h2>
              <span className="font-mono tabular-nums text-slate-400">{activeScopes.length} active</span>
            </div>
            <div className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-1 font-mono text-[11px] text-slate-300">
              {activeScopes.length === 0 ? (
                <p className="text-amber-400">No active scopes enabled.</p>
              ) : (
                activeScopes.map((s) => (
                  <div key={s} className="truncate">
                    {s}
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-slate-200">
              Sensitive & Restricted Scope Warnings ({complianceWarnings.length})
            </h2>
            {complianceWarnings.length === 0 ? (
              <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/20 text-emerald-300">
                Only non-sensitive scopes are currently active.
              </div>
            ) : (
              <div className="space-y-2">
                {complianceWarnings.map((w) => (
                  <div key={w.scope} className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200 capitalize">{w.service}</span>
                      <span
                        className={`font-mono font-medium ${
                          w.classification === "RESTRICTED" ? "text-red-400" : "text-amber-400"
                        }`}
                      >
                        {w.classification}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 truncate">{w.scope}</div>
                    <p className="text-slate-300 leading-relaxed">{w.guidance}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-slate-200">Test Google APIs Service Wrapper</h2>
            <form
              onSubmit={handleRunGoogleApi}
              className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2.5"
            >
              <div>
                <label htmlFor="google-action-select" className="block text-slate-400 mb-1">
                  Service Action
                </label>
                <select
                  id="google-action-select"
                  value={googleAction}
                  onChange={(e) =>
                    setGoogleAction(
                      e.target.value as "gmail.list" | "drive.list" | "calendar.list" | "sheets.read"
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-slate-100"
                >
                  <option value="drive.list">drive.list (List Drive Files)</option>
                  <option value="gmail.list">gmail.list (List Gmail Messages)</option>
                  <option value="calendar.list">calendar.list (Upcoming Events)</option>
                  <option value="sheets.read">sheets.read (Read Spreadsheet Range)</option>
                </select>
              </div>
              <div>
                <label htmlFor="google-param-a" className="block text-slate-400 mb-1">
                  {googleAction === "sheets.read"
                    ? "Spreadsheet ID"
                    : googleAction === "calendar.list"
                      ? "Calendar ID"
                      : "Search Query (optional)"}
                </label>
                <input
                  id="google-param-a"
                  value={googleParamA}
                  onChange={(e) => setGoogleParamA(e.target.value)}
                  placeholder={
                    googleAction === "sheets.read"
                      ? "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
                      : googleAction === "calendar.list"
                        ? "primary"
                        : "optional filter"
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-slate-100"
                />
              </div>
              {googleAction === "sheets.read" && (
                <div>
                  <label htmlFor="google-param-b" className="block text-slate-400 mb-1">
                    Range
                  </label>
                  <input
                    id="google-param-b"
                    value={googleParamB}
                    onChange={(e) => setGoogleParamB(e.target.value)}
                    placeholder="Sheet1!A1:D10"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-slate-100"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={googleTestBusy}
                className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium"
              >
                {googleTestBusy ? "Executing..." : "Run Google API"}
              </button>
              {googleTestResult && (
                <pre className="p-2 rounded bg-slate-950 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                  {googleTestResult}
                </pre>
              )}
            </form>
          </section>
        </div>
      )}
    </aside>
  );
}
