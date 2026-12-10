import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";

type TeaserRow = {
  baseline_count: unknown;
  active_votes: unknown;
  has_voted: boolean;
  cooldown_seconds: unknown;
  countdown_at: string | null;
  is_admin: boolean;
};

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function getDb(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function loadState(db: Sql, userId: string | null) {
  const rows = await db<TeaserRow>`
    select
      s.baseline_count,
      (select count(*)::int from feature_teaser_votes where is_voted = true) as active_votes,
      coalesce(v.is_voted, false) as has_voted,
      coalesce(
        greatest(
          0,
          ceil(extract(epoch from (
            v.last_toggled_at + interval '30 seconds' - clock_timestamp()
          )))::int
        ),
        0
      ) as cooldown_seconds,
      s.countdown_at::text as countdown_at,
      exists (
        select 1 from members m
        where m.user_id = ${userId} and m.is_admin = true
      ) as is_admin
    from feature_teaser_settings s
    left join feature_teaser_votes v on v.user_id = ${userId}
    where s.singleton = true
    limit 1
  `;
  const row = rows[0];
  if (!row) throw new Error("تنظیمات قابلیت آینده پیدا نشد");

  return {
    count: asNumber(row.baseline_count) + asNumber(row.active_votes),
    voted: row.has_voted,
    cooldownSeconds: asNumber(row.cooldown_seconds),
    countdownAt: row.countdown_at,
    isAdmin: row.is_admin,
  };
}

async function requireRealUser(userId: string): Promise<void> {
  const { DEV_USER_ID } = await import("@/lib/auth/verify.server");
  if (userId === DEV_USER_ID) {
    throw new Error("برای ثبت علاقه، ابتدا وارد حساب کاربری شوید");
  }
}

export const loadComingSoonTeaser = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { DEV_USER_ID } = await import("@/lib/auth/verify.server");
    const db = await getDb();
    return loadState(
      db,
      context.userId === DEV_USER_ID ? null : context.userId,
    );
  });

export const toggleComingSoonVote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireRealUser(context.userId);
    const db = await getDb();
    const changed = await db<{ is_voted: boolean }>`
      insert into feature_teaser_votes (user_id, is_voted, last_toggled_at)
      values (${context.userId}, true, clock_timestamp())
      on conflict (user_id) do update
      set
        is_voted = not feature_teaser_votes.is_voted,
        last_toggled_at = clock_timestamp()
      where feature_teaser_votes.last_toggled_at
        <= clock_timestamp() - interval '30 seconds'
      returning is_voted
    `;
    return {
      ...(await loadState(db, context.userId)),
      cooldownBlocked: changed.length === 0,
    };
  });

function parseCountdownInput(input: unknown): { targetAt: string } {
  if (
    typeof input !== "object" ||
    input === null ||
    !("targetAt" in input) ||
    typeof input.targetAt !== "string"
  ) {
    throw new Error("زمان شمارش معکوس معتبر نیست");
  }

  const target = new Date(input.targetAt);
  if (!Number.isFinite(target.getTime()) || target.getTime() <= Date.now()) {
    throw new Error("زمان باید در آینده باشد");
  }
  return { targetAt: target.toISOString() };
}

async function requireAdmin(db: Sql, userId: string): Promise<void> {
  const rows = await db<{ is_admin: boolean }>`
    select is_admin from members
    where user_id = ${userId} and is_admin = true
    limit 1
  `;
  if (!rows[0]) throw new Error("فقط ادمین می‌تواند شمارش معکوس را تغییر دهد");
}

export const setComingSoonCountdown = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseCountdownInput)
  .handler(async ({ context, data }) => {
    await requireRealUser(context.userId);
    const db = await getDb();
    await requireAdmin(db, context.userId);
    await db`
      update feature_teaser_settings
      set countdown_at = ${data.targetAt}
      where singleton = true
    `;
    return loadState(db, context.userId);
  });

export const clearComingSoonCountdown = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireRealUser(context.userId);
    const db = await getDb();
    await requireAdmin(db, context.userId);
    await db`
      update feature_teaser_settings
      set countdown_at = null
      where singleton = true
    `;
    return loadState(db, context.userId);
  });
