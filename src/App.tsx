import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { CenterWorkspace } from "./components/CenterWorkspace";
import { LeftSidebar, type LeftSidebarTab } from "./components/LeftSidebar";
import { RightInspector, type RightInspectorTab } from "./components/RightInspector";
import { DEFAULT_CONNECTORS, type ConnectorDefinition } from "./core/connectors/registry";
import { executeShellCommand } from "./core/sandbox/shellEngine";
import {
  createInitialSandboxState,
  deleteEnvVar,
  fsDelete,
  fsWrite,
  setEnvVar,
  type VirtualFSState
} from "./core/sandbox/virtualFs";
import type {
  AgentWorkflowMode,
  ChatMessage,
  ConnectorExecutionLog,
  TerminalLogEntry,
  WorkspaceEnvironment,
  WorkspaceView
} from "./core/workspace/types";
import type { AuthEnvironmentStatus } from "./google-connector/auth/authClient";
import {
  GOOGLE_EXPLICIT_SCOPES,
  type GoogleServiceName,
  type ScopeRegistryConfig
} from "./google-connector/config/scopes";

export default function App() {
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("architect");
  const [leftTab, setLeftTab] = useState<LeftSidebarTab>("files");
  const [rightTab, setRightTab] = useState<RightInspectorTab>("files");
  const [workflowMode, setWorkflowMode] = useState<AgentWorkflowMode>("single_gate");
  const [fullAutonomy, setFullAutonomy] = useState<boolean>(true);

  const [fsState, setFsState] = useState<VirtualFSState>(() => createInitialSandboxState());
  const [environment, setEnvironment] = useState<WorkspaceEnvironment | null>(null);
  const [connectors, setConnectors] = useState<ConnectorDefinition[]>(DEFAULT_CONNECTORS);
  const [googleScopes, setGoogleScopes] = useState<ScopeRegistryConfig>(GOOGLE_EXPLICIT_SCOPES);
  const [googleFiles, setGoogleFiles] = useState<Array<{ file_path: string; content: string }>>([]);
  const [googleEnvStatus, setGoogleEnvStatus] = useState<AuthEnvironmentStatus | null>(null);

  const [selectedFilePath, setSelectedFilePath] = useState<string>("/workspace/README.txt");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [awaitingApproval, setAwaitingApproval] = useState<boolean>(false);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([]);
  const [connectorLogs, setConnectorLogs] = useState<ConnectorExecutionLog[]>([]);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [statusLabel, setStatusLabel] = useState<string>("Idle");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/google-connector/bundle");
        if (!res.ok) return;
        const data = (await res.json()) as {
          envStatus: AuthEnvironmentStatus;
          files: Array<{ file_path: string; content: string }>;
        };
        setGoogleEnvStatus(data.envStatus);
        setGoogleFiles(data.files || []);
      } catch {
        // Non-blocking initial load
      }
    })();
  }, []);

  const handleViewChange = (view: WorkspaceView) => {
    setWorkspaceView(view);
    if (view === "architect") {
      setLeftTab("connectors");
      setRightTab("files");
    } else if (view === "sandbox") {
      setLeftTab("files");
      setRightTab("terminal");
    } else {
      setLeftTab("scopes");
      setRightTab("compliance");
    }
  };

  const handleDownloadFile = (filePath: string, content: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filePath.split("/").pop() || "artifact.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBundle = () => {
    const bundle = {
      exported_at: new Date().toISOString(),
      environment,
      virtual_filesystem: fsState,
      connectors,
      google_explicit_scopes: googleScopes,
      google_connector_files: googleFiles
    };
    handleDownloadFile("architect-workspace-bundle.json", JSON.stringify(bundle, null, 2));
  };

  const runAgentStream = async (
    mode: "PHASE_1" | "PHASE_2" | "FULL_AUTONOMY",
    chatHistory: ChatMessage[]
  ) => {
    setIsRunning(true);
    setErrorBanner(null);
    setStatusLabel(
      mode === "PHASE_1"
        ? "Phase 1: Designing blueprint..."
        : mode === "PHASE_2"
          ? "Phase 2: Autonomous provisioning..."
          : "Full Autonomy: Executing..."
    );

    try {
      const geminiContents = chatHistory.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }]
      }));

      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          messages: geminiContents,
          sandboxState: fsState,
          environment,
          connectors
        })
      });

      if (!response.body) {
        throw new Error("Streaming response is unavailable.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as { type: string; data: Record<string, unknown> };

          if (event.type === "status") {
            setStatusLabel(String(event.data?.message || "Running..."));
          } else if (event.type === "tool_call") {
            setStatusLabel(`Calling tool: ${String(event.data?.name || "")}`);
          } else if (event.type === "terminal_log") {
            setTerminalLogs((prev) => [...prev, event.data as unknown as TerminalLogEntry]);
          } else if (event.type === "connector_log") {
            setConnectorLogs((prev) => [event.data as unknown as ConnectorExecutionLog, ...prev]);
          } else if (event.type === "workspace_sync") {
            if (event.data?.sandboxState) {
              setFsState(event.data.sandboxState as VirtualFSState);
            }
            if (event.data?.environment) {
              setEnvironment(event.data.environment as WorkspaceEnvironment);
            }
          } else if (event.type === "final") {
            if (event.data?.sandboxState) {
              setFsState(event.data.sandboxState as VirtualFSState);
            }
            if (event.data?.environment) {
              setEnvironment(event.data.environment as WorkspaceEnvironment);
            }
            const replyText = String(event.data?.text || "");
            const nextMsg: ChatMessage = {
              id: crypto.randomUUID(),
              role: "model",
              text: replyText,
              timestamp: new Date().toISOString(),
              phase: mode === "PHASE_1" ? "PHASE_1" : mode === "PHASE_2" ? "PHASE_2" : "AUTONOMOUS"
            };
            setMessages([...chatHistory, nextMsg]);
            setAwaitingApproval(Boolean(event.data?.awaitingApproval));
            setStatusLabel(mode === "PHASE_1" ? "Awaiting approval" : "Completed");
          } else if (event.type === "error") {
            const msg = String(event.data?.message || "Agent execution failed");
            setErrorBanner(msg);
            setStatusLabel("Error");
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Agent request failed";
      setErrorBanner(msg);
      setStatusLabel("Error");
    } finally {
      setIsRunning(false);
    }
  };

  const handleSendPrompt = (prompt: string) => {
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: prompt,
      timestamp: new Date().toISOString()
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    const runMode =
      workflowMode === "full_autonomy" && fullAutonomy ? "FULL_AUTONOMY" : "PHASE_1";
    void runAgentStream(runMode, nextHistory);
  };

  const handleApproveAndProvision = () => {
    setAwaitingApproval(false);
    void runAgentStream("PHASE_2", messages);
  };

  const handleRunTerminalCommand = (command: string) => {
    const exec = executeShellCommand(fsState, command);
    setFsState(exec.state);
    setTerminalLogs((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        source: "user",
        command,
        stdout: exec.result.stdout,
        stderr: exec.result.stderr,
        exit_code: exec.result.exit_code
      }
    ]);
  };

  const handleDeleteFile = (path: string) => {
    const res = fsDelete(fsState, path);
    setFsState(res.state);
    setTerminalLogs((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        source: "user",
        command: `rm ${path}`,
        stdout: res.result.ok ? `removed ${path}` : "",
        stderr: res.result.error || "",
        exit_code: res.result.ok ? 0 : 1
      }
    ]);
  };

  const handleUpdateFileContent = (path: string, content: string) => {
    const res = fsWrite(fsState, path, content, false);
    setFsState(res.state);
  };

  const handleCreateFile = (path: string, content: string) => {
    const res = fsWrite(fsState, path, content, false);
    setFsState(res.state);
    if (res.result.ok) {
      setSelectedFilePath(res.result.path);
      setRightTab("files");
    }
  };

  const handleSetEnvVar = (key: string, value: string, isSecret: boolean) => {
    setFsState((prev) => setEnvVar(prev, key, value, isSecret));
  };

  const handleDeleteEnvVar = (key: string) => {
    setFsState((prev) => deleteEnvVar(prev, key));
  };

  const handleToggleConnector = (connectorId: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.connector_id === connectorId ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const handleAddConnector = (connector: ConnectorDefinition) => {
    setConnectors((prev) => [...prev, connector]);
  };

  const handleTestConnector = async (
    connector: ConnectorDefinition,
    customPayload?: Record<string, unknown>
  ) => {
    setRightTab("logs");
    try {
      const res = await fetch("/api/http-dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectorId: connector.connector_id,
          url: connector.endpoint_url,
          method: connector.method,
          payload: customPayload ?? { event: "sandbox_test_ping", timestamp: new Date().toISOString() },
          authHeaderName: connector.auth_header_name,
          authSecretRef: connector.auth_secret_ref,
          timeout_ms: connector.timeout_ms
        })
      });
      const log = (await res.json()) as ConnectorExecutionLog;
      setConnectorLogs((prev) => [log, ...prev]);
      setFsState((prev) => fsWrite(prev, "/logs/http_dispatch.log", JSON.stringify(log) + "\n", true).state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to dispatch connector test");
    }
  };

  const handleToggleGoogleScope = (service: GoogleServiceName, scopeUrl: string) => {
    setGoogleScopes((prev) => ({
      ...prev,
      [service]: prev[service].map((rule) =>
        rule.scope === scopeUrl ? { ...rule, enabled: !rule.enabled } : rule
      )
    }));
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0B0F17] text-slate-100">
      <header className="h-14 shrink-0 px-6 border-b border-slate-800 bg-[#0F141F] flex items-center justify-between gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleViewChange("architect");
          }}
          className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          Architect Studio
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => handleViewChange("architect")}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              workspaceView === "architect"
                ? "border-blue-500 text-slate-100"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Architect
          </button>
          <button
            type="button"
            onClick={() => handleViewChange("sandbox")}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              workspaceView === "sandbox"
                ? "border-blue-500 text-slate-100"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Sandbox OS
          </button>
          <button
            type="button"
            onClick={() => handleViewChange("google")}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              workspaceView === "google"
                ? "border-blue-500 text-slate-100"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Google APIs
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleExportBundle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Bundle
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <LeftSidebar
          activeTab={leftTab}
          onTabChange={setLeftTab}
          fsState={fsState}
          selectedFilePath={selectedFilePath}
          onSelectFile={(path) => {
            setSelectedFilePath(path);
            setRightTab("files");
          }}
          onCreateFile={handleCreateFile}
          onDeleteFile={handleDeleteFile}
          onDownloadFile={handleDownloadFile}
          onSetEnvVar={handleSetEnvVar}
          onDeleteEnvVar={handleDeleteEnvVar}
          connectors={connectors}
          onToggleConnector={handleToggleConnector}
          onAddConnector={handleAddConnector}
          onTestConnector={handleTestConnector}
          googleScopes={googleScopes}
          onToggleGoogleScope={handleToggleGoogleScope}
          googleFiles={googleFiles}
          onSelectGoogleFile={(filePath) => {
            setSelectedFilePath(filePath);
            setRightTab("files");
          }}
        />

        <CenterWorkspace
          workflowMode={workflowMode}
          onWorkflowModeChange={setWorkflowMode}
          fullAutonomy={fullAutonomy}
          onToggleAutonomy={() => setFullAutonomy((v) => !v)}
          messages={messages}
          awaitingApproval={awaitingApproval}
          isRunning={isRunning}
          statusLabel={statusLabel}
          errorBanner={errorBanner}
          onSendPrompt={handleSendPrompt}
          onApproveAndProvision={handleApproveAndProvision}
        />

        <RightInspector
          activeTab={rightTab}
          onTabChange={setRightTab}
          fsState={fsState}
          selectedFilePath={selectedFilePath}
          onSelectFile={setSelectedFilePath}
          onUpdateFileContent={handleUpdateFileContent}
          onDownloadFile={handleDownloadFile}
          googleFiles={googleFiles}
          googleScopes={googleScopes}
          googleEnvStatus={googleEnvStatus}
          connectors={connectors}
          terminalLogs={terminalLogs}
          onRunTerminalCommand={handleRunTerminalCommand}
          onClearTerminal={() => setTerminalLogs([])}
          connectorLogs={connectorLogs}
          onDispatchConnector={handleTestConnector}
        />
      </div>
    </div>
  );
}
