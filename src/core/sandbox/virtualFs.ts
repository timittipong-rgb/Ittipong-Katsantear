export interface VirtualNode {
  type: "file" | "dir";
  content?: string;
  updatedAt: string;
  category?: "system_prompt" | "json_schema" | "workflow" | "config" | "script" | "google_module";
}

export interface EnvEntry {
  value: string;
  isSecret: boolean;
}

export interface VirtualFSState {
  files: Record<string, VirtualNode>;
  env: Record<string, EnvEntry>;
  cwd: string;
}

const PROTECTED_DIRS = new Set(["/", "/workspace", "/scripts", "/config", "/logs"]);

export function createInitialSandboxState(): VirtualFSState {
  const now = new Date().toISOString();
  return {
    cwd: "/workspace",
    env: {
      SANDBOX_MODE: { value: "VIRTUAL_BROWSER", isSecret: false },
      HOME: { value: "/workspace", isSecret: false },
      CONNECTOR_ALLOW_PRIVATE_NETWORK: { value: "false", isSecret: false },
      GOOGLE_AUTH_MODE: { value: "oauth2", isSecret: false }
    },
    files: {
      "/": { type: "dir", updatedAt: now },
      "/workspace": { type: "dir", updatedAt: now },
      "/scripts": { type: "dir", updatedAt: now },
      "/config": { type: "dir", updatedAt: now },
      "/logs": { type: "dir", updatedAt: now },
      "/workspace/README.txt": {
        type: "file",
        category: "config",
        content:
          "Virtual Computer & Autonomous Sandbox\nAll files in this workspace reside in virtual sandbox memory.\nDownload files or export the workspace bundle to execute on a local Node.js or Python runtime.\n",
        updatedAt: now
      },
      "/config/workflow_spec.json": {
        type: "file",
        category: "workflow",
        content: JSON.stringify(
          {
            architecture: "Two-Phase Single-Gate & Autonomous Sandbox",
            phase_1_tool_mode: "NONE",
            phase_2_tool_mode: "AUTO",
            max_loop_steps: 15
          },
          null,
          2
        ),
        updatedAt: now
      },
      "/scripts/hello_agent.mjs": {
        type: "file",
        category: "script",
        content:
          'console.log("Sandbox runtime initialized");\nconsole.log("Ready for autonomous provisioning");\n',
        updatedAt: now
      }
    }
  };
}

export function normalizePath(cwd: string, target: string): string {
  const raw = target.startsWith("/") ? target : `${cwd === "/" ? "" : cwd}/${target}`;
  const parts = raw.split("/").filter(Boolean);
  const stack: string[] = [];
  for (const part of parts) {
    if (part === ".") continue;
    if (part === "..") {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return "/" + stack.join("/");
}

function ensureParentDirs(files: Record<string, VirtualNode>, fullPath: string, now: string) {
  const parts = fullPath.split("/").filter(Boolean);
  let current = "";
  for (let i = 0; i < parts.length - 1; i++) {
    current += "/" + parts[i];
    if (!files[current]) {
      files[current] = { type: "dir", updatedAt: now };
    }
  }
}

export function fsWrite(
  state: VirtualFSState,
  targetPath: string,
  content: string,
  append = false,
  category?: VirtualNode["category"]
) {
  const path = normalizePath(state.cwd, targetPath);
  if (PROTECTED_DIRS.has(path)) {
    return { state, result: { ok: false, path, error: "Cannot overwrite system directory" } };
  }
  const now = new Date().toISOString();
  const existing = state.files[path];
  if (existing && existing.type === "dir") {
    return { state, result: { ok: false, path, error: "Target path is a directory" } };
  }
  const nextFiles = { ...state.files };
  ensureParentDirs(nextFiles, path, now);
  const nextContent = append && existing?.content ? existing.content + content : content;
  nextFiles[path] = {
    type: "file",
    content: nextContent,
    updatedAt: now,
    category: category ?? existing?.category
  };
  return {
    state: { ...state, files: nextFiles },
    result: { ok: true, path, bytes: nextContent.length }
  };
}

export function fsRead(state: VirtualFSState, targetPath: string) {
  const path = normalizePath(state.cwd, targetPath);
  const node = state.files[path];
  if (!node) {
    return { ok: false, path, error: `File not found: ${path}` };
  }
  if (node.type === "dir") {
    return { ok: false, path, error: `Path is a directory: ${path}` };
  }
  return { ok: true, path, content: node.content ?? "" };
}

export function fsMkdir(state: VirtualFSState, targetPath: string) {
  const path = normalizePath(state.cwd, targetPath);
  if (state.files[path]) {
    return { state, result: { ok: false, path, error: `Path already exists: ${path}` } };
  }
  const now = new Date().toISOString();
  const nextFiles = { ...state.files };
  ensureParentDirs(nextFiles, path + "/placeholder", now);
  nextFiles[path] = { type: "dir", updatedAt: now };
  return { state: { ...state, files: nextFiles }, result: { ok: true, path } };
}

export function fsDelete(state: VirtualFSState, targetPath: string) {
  const path = normalizePath(state.cwd, targetPath);
  if (PROTECTED_DIRS.has(path)) {
    return { state, result: { ok: false, path, error: `Cannot delete protected system path: ${path}` } };
  }
  if (!state.files[path]) {
    return { state, result: { ok: false, path, error: `Path not found: ${path}` } };
  }
  const nextFiles = { ...state.files };
  const prefix = path + "/";
  for (const key of Object.keys(nextFiles)) {
    if (key === path || key.startsWith(prefix)) {
      delete nextFiles[key];
    }
  }
  return { state: { ...state, files: nextFiles }, result: { ok: true, path } };
}

export function fsList(state: VirtualFSState, targetPath = "/") {
  const dirPath = normalizePath(state.cwd, targetPath);
  const dirNode = state.files[dirPath];
  if (!dirNode || dirNode.type !== "dir") {
    return { ok: false, path: dirPath, entries: [], error: `Directory not found: ${dirPath}` };
  }
  const prefix = dirPath === "/" ? "/" : dirPath + "/";
  const entries: Array<{ name: string; path: string; type: "file" | "dir"; size: number }> = [];
  for (const [key, node] of Object.entries(state.files)) {
    if (key === dirPath || !key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    if (!rest.includes("/")) {
      entries.push({
        name: rest,
        path: key,
        type: node.type,
        size: node.content ? node.content.length : 0
      });
    }
  }
  entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
  return { ok: true, path: dirPath, entries };
}

export function setEnvVar(state: VirtualFSState, key: string, value: string, isSecret = false): VirtualFSState {
  return {
    ...state,
    env: {
      ...state.env,
      [key]: { value, isSecret }
    }
  };
}

export function deleteEnvVar(state: VirtualFSState, key: string): VirtualFSState {
  const nextEnv = { ...state.env };
  delete nextEnv[key];
  return {
    ...state,
    env: nextEnv
  };
}
