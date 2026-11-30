export type WorkspaceView = "architect" | "sandbox" | "google";
export type AgentWorkflowMode = "single_gate" | "full_autonomy";

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  phase?: "PHASE_1" | "PHASE_2" | "AUTONOMOUS";
  awaitingApproval?: boolean;
}

export interface TerminalLogEntry {
  id: string;
  timestamp: string;
  source: "agent" | "user";
  command: string;
  stdout: string;
  stderr: string;
  exit_code: number;
}

export interface ConnectorExecutionLog {
  id: string;
  timestamp: string;
  connector_id: string;
  method: string;
  endpoint_url: string;
  status_code: number | null;
  duration_ms: number;
  success: boolean;
  request_headers: Record<string, string>;
  request_payload: unknown;
  response_body: string;
  error?: string;
}

export interface WorkspaceEnvironment {
  project_name: string;
  runtime_target: string;
  folders: string[];
  env_variables: Array<{
    key: string;
    description: string;
    is_secret: boolean;
    default_value?: string;
  }>;
  provisioned_at?: string;
}
