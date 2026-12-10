import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTIFICATION_ARCHIVE_AFTER_MS,
  reconcileNotificationArchive,
  type TimestampedNotification,
} from "./notification-archive.ts";

function notification(
  id: string,
  createdAt: number,
): TimestampedNotification {
  return { id, createdAt };
}

test("keeps the original age and sorts active notifications newest first", () => {
  const now = 1_000_000_000;
  const result = reconcileNotificationArchive(
    [notification("older", now), notification("existing", now)],
    [notification("existing", now - 10)],
    [],
    now,
  );

  assert.deepEqual(
    result.active.map(({ id }) => id),
    ["older", "existing"],
  );
  assert.equal(result.active[1]?.createdAt, now - 10);
});

test("archives notifications at five days, including items no longer current", () => {
  const now = 2_000_000_000;
  const result = reconcileNotificationArchive(
    [notification("boundary", now - NOTIFICATION_ARCHIVE_AFTER_MS)],
    [
      notification("resolved", now - 2 * NOTIFICATION_ARCHIVE_AFTER_MS),
      notification("recent", now - NOTIFICATION_ARCHIVE_AFTER_MS + 1),
    ],
    [],
    now,
  );

  assert.deepEqual(
    result.active.map(({ id }) => id),
    ["recent"],
  );
  assert.deepEqual(
    result.archived.map(({ id }) => id),
    ["boundary", "resolved"],
  );
});

test("does not reactivate an archived notification", () => {
  const item = notification("archived", 1);
  const result = reconcileNotificationArchive([item], [], [item], 2);

  assert.deepEqual(result.active, []);
  assert.deepEqual(result.archived, [item]);
});
