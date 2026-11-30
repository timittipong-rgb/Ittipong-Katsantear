import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSandboxState, deleteEnvVar, fsDelete, fsList, fsRead, fsWrite, normalizePath, setEnvVar } from "./virtualFs";
import { executeShellCommand } from "./shellEngine";

test("normalizePath prevents traversal outside root and resolves relative paths", () => {
  assert.equal(normalizePath("/workspace", "../scripts/app.py"), "/scripts/app.py");
  assert.equal(normalizePath("/workspace", "../../../../etc/passwd"), "/etc/passwd");
  assert.equal(normalizePath("/workspace", "./demo.txt"), "/workspace/demo.txt");
});

test("virtualFs protects system directories from overwrite or deletion", () => {
  const initial = createInitialSandboxState();
  const overwriteDir = fsWrite(initial, "/workspace", "bad");
  assert.equal(overwriteDir.result.ok, false);

  const deleteProtected = fsDelete(initial, "/scripts");
  assert.equal(deleteProtected.result.ok, false);
});

test("virtualFs write, read, list, delete, and env var lifecycle works deterministically", () => {
  let state = createInitialSandboxState();
  const writeRes = fsWrite(state, "/scripts/test.js", 'console.log("ok")');
  assert.equal(writeRes.result.ok, true);
  state = writeRes.state;

  const readRes = fsRead(state, "/scripts/test.js");
  assert.equal(readRes.ok, true);
  assert.equal(readRes.content, 'console.log("ok")');

  const listRes = fsList(state, "/scripts");
  assert.equal(listRes.ok, true);
  assert.ok(listRes.entries.some((e) => e.name === "test.js"));

  const delRes = fsDelete(state, "/scripts/test.js");
  assert.equal(delRes.result.ok, true);
  assert.equal(fsRead(delRes.state, "/scripts/test.js").ok, false);

  const envAdded = setEnvVar(delRes.state, "CUSTOM_VAR", "abc", false);
  assert.equal(envAdded.env.CUSTOM_VAR.value, "abc");
  const envRemoved = deleteEnvVar(envAdded, "CUSTOM_VAR");
  assert.equal(envRemoved.env.CUSTOM_VAR, undefined);
});

test("shellEngine executes commands and reports non-zero exit codes honestly", () => {
  let state = createInitialSandboxState();
  state = setEnvVar(state, "API_SECRET", "super-secret-value", true);

  const envExec = executeShellCommand(state, "env");
  assert.equal(envExec.result.exit_code, 0);
  assert.ok(envExec.result.stdout.includes("API_SECRET=[SECRET]"));
  assert.equal(envExec.result.stdout.includes("super-secret-value"), false);

  const echoExec = executeShellCommand(state, "echo hello world > /workspace/note.txt");
  assert.equal(echoExec.result.exit_code, 0);
  state = echoExec.state;

  const catExec = executeShellCommand(state, "cat /workspace/note.txt");
  assert.equal(catExec.result.exit_code, 0);
  assert.equal(catExec.result.stdout.trim(), "hello world");

  const missingExec = executeShellCommand(state, "cat /workspace/does_not_exist.txt");
  assert.notEqual(missingExec.result.exit_code, 0);
  assert.ok(missingExec.result.stderr.includes("File not found"));

  const unknownExec = executeShellCommand(state, "foobar");
  assert.equal(unknownExec.result.exit_code, 127);
});
