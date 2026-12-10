import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { formatFeedbackTimestamp } from "./feedback-time.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const migrationsDir = join(root, "migrations");

test("feedback timestamps include seconds in fixed UTC+03:30", () => {
  assert.equal(
    formatFeedbackTimestamp("2026-12-07T20:59:59.123Z"),
    "2026-12-08 00:29:59",
  );
  assert.equal(
    formatFeedbackTimestamp(new Date("2026-12-08T00:00:00.000Z")),
    "2026-12-08 03:30:00",
  );
  assert.throws(() => formatFeedbackTimestamp("invalid"), /Invalid feedback timestamp/);
});

test("feedback migration stores household feedback and enforces message length", async () => {
  const db = new PGlite();
  await db.waitReady;
  try {
    const files = (await readdir(migrationsDir))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const name of files) {
      await db.exec(await readFile(join(migrationsDir, name), "utf8"));
    }

    await db.exec(`
      insert into households (id, name, invite_code, created_by)
      values ('home', 'Home', 'CODE01', 'user');
      insert into members (id, household_id, user_id, title, role, generation)
      values ('member', 'home', 'user', 'Member', 'parent', 'parent');
    `);
    await db.exec(`
      insert into app_feedback (id, household_id, member_id, message)
      values ('feedback', 'home', 'member', 'A useful idea');
    `);

    const stored = await db.query<{ message: string }>(
      "select message from app_feedback where id = 'feedback'",
    );
    assert.equal(stored.rows[0]?.message, "A useful idea");
    await assert.rejects(
      db.exec(`
        insert into app_feedback (id, household_id, member_id, message)
        values ('short', 'home', 'member', 'no');
      `),
    );
  } finally {
    await db.close();
  }
});
