import test from "node:test";
import assert from "node:assert/strict";
import { createFinnyOrchestratorExtension } from "../src/index.ts";

test("@qm/plugin-finny exposes the OrchestratorExtension adapter", () => {
  const ext = createFinnyOrchestratorExtension({});
  assert.equal(ext.name, "finny");
  assert.equal(typeof ext.turnPromptHook, "function");
  assert.equal(typeof ext.turnToolsHook, "function");
  assert.equal(typeof ext.approvalResolutionHook, "function");
});
