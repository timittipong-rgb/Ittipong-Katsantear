import {
  fsDelete,
  fsList,
  fsMkdir,
  fsRead,
  fsWrite,
  normalizePath,
  type VirtualFSState
} from "./virtualFs";

export interface TerminalResult {
  stdout: string;
  stderr: string;
  exit_code: number;
  cwd: string;
}

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

function simulateScriptExecution(
  runtime: "node" | "python",
  source: string
): { stdout: string; stderr: string; exit_code: number } {
  const lines = source.split("\n");
  const outputs: string[] = [];
  const regex = runtime === "node" ? /console\.log\(([^)]*)\)/g : /print\(([^)]*)\)/g;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) continue;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(trimmed)) !== null) {
      const rawArg = match[1].trim();
      const unquoted = rawArg.replace(/^['"`]|['"`]$/g, "");
      outputs.push(unquoted);
    }
  }

  if (source.includes("throw new Error") || source.includes("raise ")) {
    return {
      stdout: outputs.join("\n"),
      stderr: `[Virtual ${runtime} sim] Unhandled simulated exception in script`,
      exit_code: 1
    };
  }

  return {
    stdout:
      outputs.length > 0
        ? `${outputs.join("\n")}\n[Virtual ${runtime} sim] Completed (simulated output)`
        : `[Virtual ${runtime} sim] Parsed ${lines.length} line(s) with 0 print statements`,
    stderr: "",
    exit_code: 0
  };
}

export function executeShellCommand(
  initialState: VirtualFSState,
  rawCommand: string,
  overrideCwd?: string
): { state: VirtualFSState; result: TerminalResult } {
  const state: VirtualFSState = overrideCwd
    ? { ...initialState, cwd: normalizePath(initialState.cwd, overrideCwd) }
    : initialState;

  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { state, result: { stdout: "", stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  const redirectMatch = trimmed.match(/^(.*?)\s*(>>|>)\s*(\S+)$/);
  if (redirectMatch) {
    const leftCmd = redirectMatch[1].trim();
    const operator = redirectMatch[2];
    const targetFile = redirectMatch[3];
    const inner = executeShellCommand(state, leftCmd);
    if (inner.result.exit_code !== 0) {
      return inner;
    }
    const written = fsWrite(inner.state, targetFile, inner.result.stdout + "\n", operator === ">>");
    if (!written.result.ok) {
      return {
        state: inner.state,
        result: { stdout: "", stderr: written.result.error || "Write failed", exit_code: 1, cwd: inner.state.cwd }
      };
    }
    return {
      state: written.state,
      result: { stdout: `wrote ${written.result.bytes} bytes to ${written.result.path}`, stderr: "", exit_code: 0, cwd: written.state.cwd }
    };
  }

  const args = tokenize(trimmed);
  const cmd = args[0];

  if (cmd === "help") {
    return {
      state,
      result: {
        stdout: "Available virtual commands: ls, cd, pwd, cat, mkdir, rm, echo, env, node, python, help, clear",
        stderr: "",
        exit_code: 0,
        cwd: state.cwd
      }
    };
  }

  if (cmd === "pwd") {
    return { state, result: { stdout: state.cwd, stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "cd") {
    const target = args[1] || "/workspace";
    const nextPath = normalizePath(state.cwd, target);
    const node = state.files[nextPath];
    if (!node || node.type !== "dir") {
      return { state, result: { stdout: "", stderr: `cd: no such directory: ${target}`, exit_code: 1, cwd: state.cwd } };
    }
    const nextState = { ...state, cwd: nextPath };
    return { state: nextState, result: { stdout: nextPath, stderr: "", exit_code: 0, cwd: nextPath } };
  }

  if (cmd === "ls") {
    const target = args[1] || state.cwd;
    const listing = fsList(state, target);
    if (!listing.ok) {
      return { state, result: { stdout: "", stderr: listing.error || "ls error", exit_code: 2, cwd: state.cwd } };
    }
    const formatted = listing.entries.map((e) => (e.type === "dir" ? `${e.name}/` : `${e.name} (${e.size}B)`)).join("\n");
    return { state, result: { stdout: formatted || "(empty)", stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "cat") {
    if (!args[1]) {
      return { state, result: { stdout: "", stderr: "cat: missing file operand", exit_code: 1, cwd: state.cwd } };
    }
    const read = fsRead(state, args[1]);
    if (!read.ok) {
      return { state, result: { stdout: "", stderr: read.error || "cat error", exit_code: 1, cwd: state.cwd } };
    }
    return { state, result: { stdout: read.content || "", stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "mkdir") {
    if (!args[1]) {
      return { state, result: { stdout: "", stderr: "mkdir: missing operand", exit_code: 1, cwd: state.cwd } };
    }
    const created = fsMkdir(state, args[1]);
    if (!created.result.ok) {
      return { state, result: { stdout: "", stderr: created.result.error || "mkdir error", exit_code: 1, cwd: state.cwd } };
    }
    return { state: created.state, result: { stdout: `created ${created.result.path}`, stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "rm") {
    if (!args[1]) {
      return { state, result: { stdout: "", stderr: "rm: missing operand", exit_code: 1, cwd: state.cwd } };
    }
    const deleted = fsDelete(state, args[1]);
    if (!deleted.result.ok) {
      return { state, result: { stdout: "", stderr: deleted.result.error || "rm error", exit_code: 1, cwd: state.cwd } };
    }
    return { state: deleted.state, result: { stdout: `removed ${deleted.result.path}`, stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "echo") {
    return { state, result: { stdout: args.slice(1).join(" "), stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "env") {
    const lines = Object.entries(state.env).map(([k, v]) => `${k}=${v.isSecret ? "[SECRET]" : v.value}`);
    return { state, result: { stdout: lines.join("\n"), stderr: "", exit_code: 0, cwd: state.cwd } };
  }

  if (cmd === "node" || cmd === "python") {
    if (!args[1]) {
      return { state, result: { stdout: "", stderr: `${cmd}: missing script file or inline flag`, exit_code: 2, cwd: state.cwd } };
    }
    if ((cmd === "node" && args[1] === "-e") || (cmd === "python" && args[1] === "-c")) {
      const sim = simulateScriptExecution(cmd, args.slice(2).join(" "));
      return { state, result: { ...sim, cwd: state.cwd } };
    }
    const fileRes = fsRead(state, args[1]);
    if (!fileRes.ok) {
      return { state, result: { stdout: "", stderr: `${cmd}: can't open file '${args[1]}': No such file`, exit_code: 2, cwd: state.cwd } };
    }
    const sim = simulateScriptExecution(cmd, fileRes.content || "");
    return { state, result: { ...sim, cwd: state.cwd } };
  }

  return {
    state,
    result: { stdout: "", stderr: `sh: ${cmd}: command not found (run 'help')`, exit_code: 127, cwd: state.cwd }
  };
}
