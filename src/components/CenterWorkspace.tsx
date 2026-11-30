import React, { useState } from "react";
import { Check, Send } from "lucide-react";
import type { AgentWorkflowMode, ChatMessage } from "../core/workspace/types";

interface CenterWorkspaceProps {
  workflowMode: AgentWorkflowMode;
  onWorkflowModeChange: (mode: AgentWorkflowMode) => void;
  fullAutonomy: boolean;
  onToggleAutonomy: () => void;
  messages: ChatMessage[];
  awaitingApproval: boolean;
  isRunning: boolean;
  statusLabel: string;
  errorBanner: string | null;
  onSendPrompt: (prompt: string) => void;
  onApproveAndProvision: () => void;
}

const STARTER_PROMPTS = [
  "ออกแบบระบบ AI ตอบคำถามลูกค้าจาก PDF พร้อมส่งสรุปเคสเข้า n8n",
  "สร้างสคริปต์ตรวจสอบข้อมูลใน /scripts/check.mjs แล้วทดสอบรันใน Terminal",
  "สรุปโครงสร้าง Google APIs Modular Connector และตรวจสอบ Scope ความปลอดภัย"
];

export function CenterWorkspace({
  workflowMode,
  onWorkflowModeChange,
  fullAutonomy,
  onToggleAutonomy,
  messages,
  awaitingApproval,
  isRunning,
  statusLabel,
  errorBanner,
  onSendPrompt,
  onApproveAndProvision
}: CenterWorkspaceProps) {
  const [input, setInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isRunning) return;
    onSendPrompt(input.trim());
    setInput("");
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col bg-[#0B0F17] min-h-0">
      <div className="px-5 py-3 border-b border-slate-800 bg-[#0F141F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 bg-[#0B0F17] rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => onWorkflowModeChange("single_gate")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                workflowMode === "single_gate"
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Single-Gate Approval
            </button>
            <button
              type="button"
              onClick={() => onWorkflowModeChange("full_autonomy")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                workflowMode === "full_autonomy"
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sandbox Autonomy
            </button>
          </div>

          {workflowMode === "full_autonomy" && (
            <button
              type="button"
              onClick={onToggleAutonomy}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                fullAutonomy
                  ? "border-emerald-600/60 bg-emerald-950/50 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              Full Autonomy Mode: {fullAutonomy ? "ON" : "OFF"}
            </button>
          )}
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-2 font-mono tabular-nums">
          <span>State:</span>
          <span className={isRunning ? "text-amber-300" : "text-slate-200"}>{statusLabel}</span>
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="mx-5 mt-4 px-4 py-3 rounded-lg border border-red-800/70 bg-red-950/40 text-xs text-red-200"
        >
          {errorBanner}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0">
        {messages.length === 0 ? (
          <div className="max-w-xl mx-auto py-10 space-y-6">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-slate-100 tracking-tight text-balance">
                AI Solutions Architect & Autonomous Sandbox
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Design 5-step AI architectures with single-gate human approval, execute commands in a simulated
                browser OS, or audit your modular Google APIs connector scopes.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-400">Starter Prompts</div>
              <div className="space-y-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendPrompt(prompt)}
                    disabled={isRunning}
                    className="w-full text-left px-4 py-3 rounded-lg border border-slate-800 bg-[#0F141F] hover:border-slate-700 hover:bg-slate-900 text-xs text-slate-200 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`p-4 rounded-lg border text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "border-blue-800/50 bg-blue-950/20 text-slate-100 ml-8"
                  : "border-slate-800 bg-[#0F141F] text-slate-200 mr-4"
              }`}
            >
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <span className="font-medium text-slate-300">
                  {msg.role === "user" ? "You" : "Principal AI Architect"}
                </span>
                {msg.phase && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{msg.phase}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {new Date(msg.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <div className="text-sm text-slate-200">{msg.text}</div>
            </div>
          ))
        )}

        {awaitingApproval && !isRunning && workflowMode === "single_gate" && (
          <div className="p-4 rounded-lg border border-emerald-700/60 bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-medium text-emerald-200">
                Single-Gate Approval Ready
              </div>
              <p className="text-xs text-emerald-300/80">
                Approve once to provision virtual folders, save blueprint artifacts, and run active connectors continuously.
              </p>
            </div>
            <button
              type="button"
              onClick={onApproveAndProvision}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              Approve & Provision Environment
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-slate-800 bg-[#0F141F] flex items-center gap-2">
        <label htmlFor="agent-prompt-input" className="sr-only">
          Agent prompt
        </label>
        <input
          id="agent-prompt-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            awaitingApproval
              ? "Request plan adjustments before approving, or click Approve above..."
              : "Describe an AI system to architect or a sandbox task to execute..."
          }
          className="flex-1 px-4 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={isRunning || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </main>
  );
}
