import assert from "node:assert/strict";
import test from "node:test";
import {
  countNewRealtimeActivity,
  createRealtimeSnapshot,
} from "./realtime-activity.ts";

test("does not report old activity on the first visit", () => {
  assert.deepEqual(
    countNewRealtimeActivity(null, {
      messages: ["message-1"],
      tasks: ["task-1"],
    }),
    { messageCount: 0, taskCount: 0 },
  );
});

test("counts only unseen messages and tasks", () => {
  const previous = createRealtimeSnapshot(
    { messages: ["message-1"], tasks: ["task-1"] },
    100,
  );
  assert.deepEqual(
    countNewRealtimeActivity(previous, {
      messages: ["message-1", "message-2"],
      tasks: ["task-1", "task-2", "task-3"],
    }),
    { messageCount: 1, taskCount: 2 },
  );
});
