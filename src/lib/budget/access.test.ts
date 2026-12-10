import assert from "node:assert/strict";
import test from "node:test";
import {
  canAssignChecklistTask,
  canManageChecklistAssignments,
  canRequestPocketMoney,
} from "./access.ts";

test("only parents and admins can assign checklist tasks to other members", () => {
  assert.equal(canManageChecklistAssignments({ role: "parent", isAdmin: false }), true);
  assert.equal(canManageChecklistAssignments({ role: "member", isAdmin: true }), true);
  assert.equal(canManageChecklistAssignments({ role: "member", isAdmin: false }), false);
  assert.equal(canAssignChecklistTask({ role: "member", isAdmin: false }, "self", "self"), true);
  assert.equal(canAssignChecklistTask({ role: "member", isAdmin: false }, "other", "self"), false);
  assert.equal(canAssignChecklistTask({ role: "parent", isAdmin: false }, "other", "self"), true);
});

test("only child members without parent or admin privileges can request pocket money", () => {
  assert.equal(canRequestPocketMoney({ role: "member", generation: "child", isAdmin: false }), true);
  assert.equal(canRequestPocketMoney({ role: "parent", generation: "child", isAdmin: false }), false);
  assert.equal(canRequestPocketMoney({ role: "member", generation: "parent", isAdmin: false }), false);
  assert.equal(canRequestPocketMoney({ role: "member", generation: "child", isAdmin: true }), false);
});
