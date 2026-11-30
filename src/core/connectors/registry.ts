export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ConnectorProtocol = "REST" | "Webhook" | "MCP";

export interface ConnectorDefinition {
  connector_id: string;
  name: string;
  enabled: boolean;
  description: string;
  protocol: ConnectorProtocol;
  endpoint_url: string;
  method: HttpMethod;
  auth_header_name?: string;
  auth_secret_ref?: string;
  timeout_ms: number;
  payload_schema: Record<string, unknown>;
}

export const DEFAULT_CONNECTORS: ConnectorDefinition[] = [
  {
    connector_id: "n8n_workflow_trigger",
    name: "n8n Webhook Trigger",
    enabled: true,
    description: "Trigger an n8n automation workflow with structured JSON payload.",
    protocol: "Webhook",
    endpoint_url: "https://example.n8n.cloud/webhook/architect-trigger",
    method: "POST",
    auth_header_name: "X-N8N-Signature",
    auth_secret_ref: "N8N_WEBHOOK_SECRET",
    timeout_ms: 10000,
    payload_schema: {
      type: "OBJECT",
      properties: {
        event: { type: "STRING", description: "Workflow event name" },
        project_id: { type: "STRING", description: "Workspace project ID" },
        data: {
          type: "OBJECT",
          properties: {
            summary: { type: "STRING", description: "Payload summary" }
          }
        }
      },
      required: ["event", "data"]
    }
  },
  {
    connector_id: "make_scenario_sync",
    name: "Make Scenario Sync",
    enabled: false,
    description: "Send structured records to a Make.com scenario webhook.",
    protocol: "Webhook",
    endpoint_url: "https://hook.eu2.make.com/example-scenario",
    method: "POST",
    auth_header_name: "X-Make-Key",
    auth_secret_ref: "MAKE_WEBHOOK_KEY",
    timeout_ms: 10000,
    payload_schema: {
      type: "OBJECT",
      properties: {
        action: { type: "STRING", description: "Sync action" },
        record_id: { type: "STRING", description: "External record identifier" }
      },
      required: ["action"]
    }
  }
];

export function buildConnectorDeclarationsPreview(connectors: ConnectorDefinition[]) {
  return connectors
    .filter((c) => c.enabled)
    .map((c) => ({
      name: `connector_${c.connector_id}`,
      description: `[External ${c.protocol} ${c.method}] ${c.description}`,
      parameters: c.payload_schema
    }));
}
