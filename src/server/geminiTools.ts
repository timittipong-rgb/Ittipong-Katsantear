import { Type, type FunctionDeclaration, type Schema } from "@google/genai";
import type { ConnectorDefinition } from "../core/connectors/registry";

function normalizeSchemaNode(node: Record<string, unknown>): Schema {
  const rawType = String(node.type || "OBJECT").toUpperCase();
  const mappedType =
    rawType === "STRING"
      ? Type.STRING
      : rawType === "NUMBER"
        ? Type.NUMBER
        : rawType === "INTEGER"
          ? Type.INTEGER
          : rawType === "BOOLEAN"
            ? Type.BOOLEAN
            : rawType === "ARRAY"
              ? Type.ARRAY
              : Type.OBJECT;

  const result: Schema = { type: mappedType };
  if (typeof node.description === "string") {
    result.description = node.description;
  }
  if (mappedType === Type.OBJECT) {
    const props: Record<string, Schema> = {};
    if (node.properties && typeof node.properties === "object") {
      for (const [k, v] of Object.entries(node.properties as Record<string, Record<string, unknown>>)) {
        props[k] = normalizeSchemaNode(v);
      }
    }
    if (Object.keys(props).length === 0) {
      props.data = { type: Type.STRING, description: "JSON payload data" };
    }
    result.properties = props;
    if (Array.isArray(node.required)) {
      result.required = node.required.map(String);
    }
  }
  if (mappedType === Type.ARRAY && node.items && typeof node.items === "object") {
    result.items = normalizeSchemaNode(node.items as Record<string, unknown>);
  }
  return result;
}

export const BUILT_IN_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "provision_environment",
    description:
      "Create or initialize the virtual agent project workspace, folder hierarchy, runtime target, and environment variable definitions.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        project_name: { type: Type.STRING },
        runtime_target: { type: Type.STRING, description: "python | nodejs | n8n | make | hybrid" },
        folders: { type: Type.ARRAY, items: { type: Type.STRING } },
        env_variables: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              key: { type: Type.STRING },
              description: { type: Type.STRING },
              is_secret: { type: Type.BOOLEAN },
              default_value: { type: Type.STRING }
            },
            required: ["key", "description", "is_secret"]
          }
        }
      },
      required: ["project_name", "runtime_target", "folders", "env_variables"]
    }
  },
  {
    name: "save_workspace_artifact",
    description:
      "Save a generated blueprint, system prompt, JSON schema, workflow spec, or script into the workspace file explorer.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        file_path: {
          type: Type.STRING,
          description: "Path such as /config/system_prompt.md, /config/workflow_spec.json, or /scripts/agent.ts"
        },
        category: {
          type: Type.STRING,
          description: "system_prompt | json_schema | workflow | config | script"
        },
        content: { type: Type.STRING }
      },
      required: ["file_path", "category", "content"]
    }
  },
  {
    name: "invoke_external_connector",
    description: "Execute a registered external API or Webhook connector by connector_id.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        connector_id: { type: Type.STRING },
        payload_json: { type: Type.STRING, description: "JSON-encoded payload object" }
      },
      required: ["connector_id", "payload_json"]
    }
  },
  {
    name: "fs_write",
    description: "Create, overwrite, or append a file in the virtual sandbox filesystem.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING },
        content: { type: Type.STRING },
        append: { type: Type.BOOLEAN }
      },
      required: ["path", "content"]
    }
  },
  {
    name: "fs_read",
    description: "Read a file from the virtual sandbox filesystem.",
    parameters: {
      type: Type.OBJECT,
      properties: { path: { type: Type.STRING } },
      required: ["path"]
    }
  },
  {
    name: "fs_delete",
    description: "Delete a file or non-system directory from the virtual sandbox filesystem.",
    parameters: {
      type: Type.OBJECT,
      properties: { path: { type: Type.STRING } },
      required: ["path"]
    }
  },
  {
    name: "fs_list",
    description: "List entries inside a directory in the virtual sandbox filesystem.",
    parameters: {
      type: Type.OBJECT,
      properties: { path: { type: Type.STRING } },
      required: ["path"]
    }
  },
  {
    name: "terminal_exec",
    description:
      "Execute a simulated shell command (ls, cd, pwd, cat, mkdir, rm, echo, env, node, python, help) and return stdout, stderr, and exit_code.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: { type: Type.STRING },
        cwd: { type: Type.STRING }
      },
      required: ["command"]
    }
  },
  {
    name: "set_env_var",
    description: "Set or update a virtual environment variable in the sandbox.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING },
        value: { type: Type.STRING },
        is_secret: { type: Type.BOOLEAN }
      },
      required: ["key", "value"]
    }
  }
];

export function toGeminiConnectorDeclarations(connectors: ConnectorDefinition[]): FunctionDeclaration[] {
  return connectors
    .filter((c) => c.enabled)
    .map((c) => ({
      name: `connector_${c.connector_id}`,
      description: `[External ${c.protocol} ${c.method}] ${c.description}`,
      parameters: normalizeSchemaNode(c.payload_schema)
    }));
}
