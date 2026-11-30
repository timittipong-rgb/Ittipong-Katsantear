import React, { useState } from "react";
import { Download, FileText, Folder, Plus, Send, Trash2 } from "lucide-react";
import type { ConnectorDefinition, HttpMethod } from "../core/connectors/registry";
import type { VirtualFSState } from "../core/sandbox/virtualFs";
import type { GoogleServiceName, ScopeRegistryConfig } from "../google-connector/config/scopes";

export type LeftSidebarTab = "files" | "connectors" | "scopes";

interface LeftSidebarProps {
  activeTab: LeftSidebarTab;
  onTabChange: (tab: LeftSidebarTab) => void;
  fsState: VirtualFSState;
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string) => void;
  onDeleteFile: (path: string) => void;
  onDownloadFile: (path: string, content: string) => void;
  onSetEnvVar: (key: string, value: string, isSecret: boolean) => void;
  onDeleteEnvVar: (key: string) => void;
  connectors: ConnectorDefinition[];
  onToggleConnector: (connectorId: string) => void;
  onAddConnector: (connector: ConnectorDefinition) => void;
  onTestConnector: (connector: ConnectorDefinition) => void;
  googleScopes: ScopeRegistryConfig;
  onToggleGoogleScope: (service: GoogleServiceName, scopeUrl: string) => void;
  googleFiles: Array<{ file_path: string; content: string }>;
  onSelectGoogleFile: (filePath: string) => void;
}

const PROTECTED_DIRS = new Set(["/workspace", "/scripts", "/config", "/logs"]);

export function LeftSidebar({
  activeTab,
  onTabChange,
  fsState,
  selectedFilePath,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onDownloadFile,
  onSetEnvVar,
  onDeleteEnvVar,
  connectors,
  onToggleConnector,
  onAddConnector,
  onTestConnector,
  googleScopes,
  onToggleGoogleScope,
  googleFiles,
  onSelectGoogleFile
}: LeftSidebarProps) {
  const [showSecrets, setShowSecrets] = useState(false);
  const [showNewFileForm, setShowNewFileForm] = useState(false);
  const [newFilePath, setNewFilePath] = useState("/workspace/");
  const [newFileContent, setNewFileContent] = useState("");
  const [showEnvForm, setShowEnvForm] = useState(false);
  const [envKey, setEnvKey] = useState("");
  const [envValue, setEnvValue] = useState("");
  const [envSecret, setEnvSecret] = useState(false);
  const [envError, setEnvError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [connectorId, setConnectorId] = useState("");
  const [description, setDescription] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [method, setMethod] = useState<HttpMethod>("POST");
  const [authHeader, setAuthHeader] = useState("Authorization");
  const [secretRef, setSecretRef] = useState("");
  const [schemaText, setSchemaText] = useState(
    '{"type":"OBJECT","properties":{"event":{"type":"STRING"},"message":{"type":"STRING"}},"required":["event"]}'
  );
  const [formError, setFormError] = useState("");

  const handleSaveNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFilePath.trim();
    if (!cleaned || cleaned === "/" || PROTECTED_DIRS.has(cleaned)) return;
    onCreateFile(cleaned.startsWith("/") ? cleaned : `/workspace/${cleaned}`, newFileContent);
    setShowNewFileForm(false);
    setNewFilePath("/workspace/");
    setNewFileContent("");
  };

  const handleSaveEnvVar = (e: React.FormEvent) => {
    e.preventDefault();
    setEnvError("");
    const cleanedKey = envKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!cleanedKey) {
      setEnvError("Variable key is required.");
      return;
    }
    if (cleanedKey === "GEMINI_API_KEY" || cleanedKey === "API_KEY") {
      setEnvError("GEMINI_API_KEY must be configured in Settings > Secrets.");
      return;
    }
    onSetEnvVar(cleanedKey, envValue, envSecret);
    setShowEnvForm(false);
    setEnvKey("");
    setEnvValue("");
    setEnvSecret(false);
  };

  const sortedPaths = Object.keys(fsState.files)
    .filter((p) => p !== "/")
    .sort();

  const handleCreateConnector = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const cleanId = connectorId.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!cleanId || !description.trim() || !endpointUrl.trim()) {
      setFormError("Connector ID, description, and endpoint URL are required.");
      return;
    }
    try {
      new URL(endpointUrl.trim());
    } catch {
      setFormError("Enter a valid URL starting with https://");
      return;
    }
    let parsedSchema: Record<string, unknown>;
    try {
      parsedSchema = JSON.parse(schemaText) as Record<string, unknown>;
    } catch {
      setFormError("Payload schema must be valid JSON.");
      return;
    }

    onAddConnector({
      connector_id: cleanId,
      name: connectorId.trim(),
      enabled: true,
      description: description.trim(),
      protocol: "REST",
      endpoint_url: endpointUrl.trim(),
      method,
      auth_header_name: authHeader.trim() || undefined,
      auth_secret_ref: secretRef.trim() || undefined,
      timeout_ms: 10000,
      payload_schema: parsedSchema
    });

    setShowAddForm(false);
    setConnectorId("");
    setDescription("");
    setEndpointUrl("");
    setSecretRef("");
  };

  return (
    <aside className="w-full lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0F141F] flex flex-col min-h-0">
      <div className="p-3 border-b border-slate-800">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => onTabChange("files")}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === "files" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Files
          </button>
          <button
            type="button"
            onClick={() => onTabChange("connectors")}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === "connectors" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Connectors
          </button>
          <button
            type="button"
            onClick={() => onTabChange("scopes")}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === "scopes" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Google APIs
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6 min-h-0">
        {activeTab === "files" && (
          <>
            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-semibold text-slate-300">Virtual Sandbox Files</h2>
                <button
                  type="button"
                  onClick={() => setShowNewFileForm((v) => !v)}
                  className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
                >
                  {showNewFileForm ? "Cancel" : "+ New File"}
                </button>
              </div>
              {showNewFileForm && (
                <form
                  onSubmit={handleSaveNewFile}
                  className="mb-3 p-2.5 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2 text-xs"
                >
                  <div>
                    <label htmlFor="new-file-path" className="block text-slate-400 mb-1">
                      File Path
                    </label>
                    <input
                      id="new-file-path"
                      value={newFilePath}
                      onChange={(e) => setNewFilePath(e.target.value)}
                      placeholder="/workspace/custom.txt"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-file-content" className="block text-slate-400 mb-1">
                      Initial Content
                    </label>
                    <textarea
                      id="new-file-content"
                      rows={3}
                      value={newFileContent}
                      onChange={(e) => setNewFileContent(e.target.value)}
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium"
                  >
                    Create File
                  </button>
                </form>
              )}
              <div className="space-y-0.5">
                {sortedPaths.map((p) => {
                  const node = fsState.files[p];
                  const isSelected = selectedFilePath === p;
                  const canDelete = !PROTECTED_DIRS.has(p);
                  return (
                    <div
                      key={p}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs ${
                        isSelected ? "bg-blue-600/20 text-blue-200" : "text-slate-300 hover:bg-slate-800/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => node.type === "file" && onSelectFile(p)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        {node.type === "dir" ? (
                          <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate font-mono">{p}</span>
                      </button>
                      {node.type === "file" && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Download ${p}`}
                            onClick={() => onDownloadFile(p, node.content || "")}
                            className="p-1 text-slate-400 hover:text-slate-100 rounded"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              aria-label={`Delete ${p}`}
                              onClick={() => onDeleteFile(p)}
                              className="p-1 text-slate-400 hover:text-red-400 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="pt-4 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="text-xs font-semibold text-slate-300">Environment Variables</h2>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowSecrets((v) => !v)}
                    className="text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap"
                  >
                    {showSecrets ? "Hide" : "Show"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEnvForm((v) => !v)}
                    className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap"
                  >
                    {showEnvForm ? "Cancel" : "+ Add Var"}
                  </button>
                </div>
              </div>
              {showEnvForm && (
                <form
                  onSubmit={handleSaveEnvVar}
                  className="mb-3 p-2.5 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2 text-xs"
                >
                  <div>
                    <label htmlFor="env-var-key" className="block text-slate-400 mb-1">
                      Variable Name
                    </label>
                    <input
                      id="env-var-key"
                      value={envKey}
                      onChange={(e) => setEnvKey(e.target.value)}
                      placeholder="e.g. SPREADSHEET_ID"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="env-var-value" className="block text-slate-400 mb-1">
                      Value
                    </label>
                    <input
                      id="env-var-value"
                      value={envValue}
                      onChange={(e) => setEnvValue(e.target.value)}
                      placeholder="Enter value"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={envSecret}
                      onChange={(e) => setEnvSecret(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-900 text-blue-600"
                    />
                    <span>Mask value in explorer</span>
                  </label>
                  {envError && <p className="text-red-400">{envError}</p>}
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium"
                  >
                    Save Variable
                  </button>
                </form>
              )}
              <div className="space-y-2 text-xs font-mono">
                {Object.entries(fsState.env).map(([k, v]) => (
                  <div
                    key={k}
                    className="py-1.5 border-b border-slate-800/60 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-slate-300 truncate" title={k}>
                        {k}
                      </div>
                      <div className="text-slate-400 truncate">
                        {v.isSecret && !showSecrets ? "••••••" : v.value || "(empty)"}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete env ${k}`}
                      onClick={() => onDeleteEnvVar(k)}
                      className="p-1 text-slate-500 hover:text-red-400 rounded shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {activeTab === "connectors" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-300">API & Webhook Registry</h2>
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {showAddForm ? "Cancel" : "Add Connector"}
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleCreateConnector}
                className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2.5 text-xs"
              >
                <div>
                  <label htmlFor="conn-id" className="block text-slate-400 mb-1">
                    Connector ID
                  </label>
                  <input
                    id="conn-id"
                    value={connectorId}
                    onChange={(e) => setConnectorId(e.target.value)}
                    placeholder="e.g. gas_lead_sync"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="conn-desc" className="block text-slate-400 mb-1">
                    Description for AI
                  </label>
                  <input
                    id="conn-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe when and how the agent should invoke this API"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="conn-url" className="block text-slate-400 mb-1">
                    Endpoint URL
                  </label>
                  <input
                    id="conn-url"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://hook.example.com/trigger"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="conn-method" className="block text-slate-400 mb-1">
                      HTTP Method
                    </label>
                    <select
                      id="conn-method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as HttpMethod)}
                      className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100"
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                      <option value="DELETE">DELETE</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="conn-header" className="block text-slate-400 mb-1">
                      Auth Header
                    </label>
                    <input
                      id="conn-header"
                      value={authHeader}
                      onChange={(e) => setAuthHeader(e.target.value)}
                      placeholder="Authorization"
                      className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="conn-secret" className="block text-slate-400 mb-1">
                    Secret Env Var Name
                  </label>
                  <input
                    id="conn-secret"
                    value={secretRef}
                    onChange={(e) => setSecretRef(e.target.value)}
                    placeholder="e.g. N8N_WEBHOOK_SECRET"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="conn-schema" className="block text-slate-400 mb-1">
                    Payload JSON Schema
                  </label>
                  <textarea
                    id="conn-schema"
                    rows={3}
                    value={schemaText}
                    onChange={(e) => setSchemaText(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                  />
                </div>
                {formError && <p className="text-red-400">{formError}</p>}
                <button
                  type="submit"
                  className="w-full py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium"
                >
                  Save Connector
                </button>
              </form>
            )}

            <div className="space-y-2">
              {connectors.map((c) => (
                <div key={c.connector_id} className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={c.enabled}
                        onChange={() => onToggleConnector(c.connector_id)}
                        className="rounded border-slate-700 bg-slate-900 text-blue-600"
                      />
                      <span className="font-mono truncate">{c.connector_id}</span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Test ${c.connector_id}`}
                      onClick={() => onTestConnector(c)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 hover:text-white border border-slate-700 rounded whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      Test
                    </button>
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <span className="font-mono text-slate-300">{c.method}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.protocol}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.enabled ? "Active tool" : "Disabled"}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{c.description}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === "scopes" && (
          <>
            <section className="space-y-4">
              <div>
                <h2 className="text-xs font-semibold text-slate-300">Explicit Google API Scopes</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Toggle individual scopes per service. Wildcards are strictly prohibited.
                </p>
              </div>
              {(Object.entries(googleScopes) as Array<[GoogleServiceName, ScopeRegistryConfig[GoogleServiceName]]>).map(
                ([service, rules]) => (
                  <div key={service} className="space-y-2 pb-3 border-b border-slate-800/80 last:border-b-0">
                    <h3 className="text-xs font-semibold text-slate-200 capitalize">{service}</h3>
                    <div className="space-y-2">
                      {rules.map((rule) => {
                        const shortName = rule.scope.split("/").pop() || rule.scope;
                        const classColor =
                          rule.classification === "RESTRICTED"
                            ? "text-red-400"
                            : rule.classification === "SENSITIVE"
                              ? "text-amber-400"
                              : "text-emerald-400";
                        return (
                          <label
                            key={rule.scope}
                            className="flex items-start gap-2.5 p-2 rounded-md border border-slate-800/80 bg-[#0B0F17] cursor-pointer hover:border-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={() => onToggleGoogleScope(service, rule.scope)}
                              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-mono text-slate-200 truncate">{shortName}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <span className={`font-medium ${classColor}`}>{rule.classification}</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{rule.description}</span>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )
              )}
            </section>

            <section className="pt-3 border-t border-slate-800">
              <h2 className="text-xs font-semibold text-slate-300 mb-2">Modular Connector Files (10)</h2>
              <div className="space-y-1">
                {googleFiles.map((gf) => (
                  <button
                    key={gf.file_path}
                    type="button"
                    onClick={() => onSelectGoogleFile(gf.file_path)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left font-mono ${
                      selectedFilePath === gf.file_path
                        ? "bg-blue-600/20 text-blue-200"
                        : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{gf.file_path}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
