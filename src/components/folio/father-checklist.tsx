import { useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, m } from "motion/react";
import { Check, Plus, Trash2, Users, X } from "lucide-react";
import {
  JALALI_MONTHS,
  formatPlain,
  formatToman,
  slotState,
  type Board,
} from "@/lib/budget/model";
import { canManageChecklistAssignments } from "@/lib/budget/access";
import {
  createChecklistTask,
  deleteChecklistTask,
  reviewApprovalRequest,
} from "@/lib/budget/server";

type TaskStatus = "pending" | "done" | "rejected";

type LegacyCustomTask = {
  id: string;
  title: string;
  memberId: string;
  createdAt: number;
};

type ChecklistItem = {
  id: string;
  title: string;
  subtitle?: string;
  memberId: string;
  memberTitle: string;
  priority: number;
  status: TaskStatus;
  approvalRequestId?: string;
  isCustom?: boolean;
  isLegacy?: boolean;
  createdBy?: string;
};

function storageKey(householdId: string, jy: number, jm: number, suffix: string) {
  return `folio.father-checklist.${suffix}.${householdId}.${jy}-${jm}`;
}

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function memberName(board: Board, id: string) {
  return board.members.find((member) => member.id === id)?.title ?? "عضو";
}

export function FatherChecklist({
  board,
  month,
  busy,
  run,
}: {
  board: Board;
  month: { jy: number; jm: number };
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const statusKey = storageKey(board.household.id, month.jy, month.jm, "status");
  const customKey = storageKey(board.household.id, month.jy, month.jm, "custom");

  const [statuses, setStatuses] = useState<Record<string, TaskStatus>>(() => loadJson(statusKey, {}));
  const [legacyTasks, setLegacyTasks] = useState<LegacyCustomTask[]>(() => loadJson(customKey, []));
  const canAssign = canManageChecklistAssignments(board.me);
  const [selectedMember, setSelectedMember] = useState<string>(canAssign ? "all" : board.me.id);
  const [newTitle, setNewTitle] = useState("");
  const [newMemberId, setNewMemberId] = useState<string>(board.me.id);

  function setItemStatus(id: string, next: TaskStatus) {
    setStatuses((prev) => {
      const updated = { ...prev, [id]: prev[id] === next ? "pending" : next };
      saveJson(statusKey, updated);
      return updated;
    });
  }

  async function handleAddCustom(e: FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const targetMemberId = canAssign
      ? selectedMember !== "all"
        ? selectedMember
        : newMemberId || board.me.id
      : board.me.id;
    const added = await run(
      () => createChecklistTask({ data: { title, memberId: targetMemberId, jy: month.jy, jm: month.jm } }),
      "کار به چک‌لیست اضافه شد",
    );
    if (added) setNewTitle("");
  }

  function removeLegacyTask(id: string) {
    const next = legacyTasks.filter((task) => task.id !== id);
    setLegacyTasks(next);
    saveJson(customKey, next);
  }

  const allItems = useMemo<ChecklistItem[]>(() => {
    const list: ChecklistItem[] = [];

    // 1. Overdue & due installments for this month
    for (const inst of board.installments) {
      const st = slotState(inst, month.jy, month.jm);
      if (st === "overdue") {
        const id = `inst-${inst.id}-${month.jy}-${month.jm}`;
        list.push({
          id,
          title: `پرداخت قسط معوق: ${inst.title}`,
          subtitle: formatToman(inst.monthlyRials),
          memberId: inst.memberId,
          memberTitle: memberName(board, inst.memberId),
          priority: 1,
          status: statuses[id] ?? "pending",
        });
      } else if (st === "due") {
        const id = `inst-${inst.id}-${month.jy}-${month.jm}`;
        list.push({
          id,
          title: `پرداخت قسط این ماه: ${inst.title}`,
          subtitle: formatToman(inst.monthlyRials),
          memberId: inst.memberId,
          memberTitle: memberName(board, inst.memberId),
          priority: 2,
          status: statuses[id] ?? "pending",
        });
      }
    }

    // 2. Pending approval requests (allowance or admin approvals)
    for (const req of board.approvalRequests) {
      if (req.status !== "pending") continue;
      if (!board.me.isAdmin && req.requestType !== "allowance_request") continue;
      const isAllowance = req.requestType === "allowance_request";
      list.push({
        id: `req-${req.id}`,
        title: isAllowance
          ? `تایید پول توجیبی ${req.requesterTitle}`
          : `بررسی درخواست ${req.requesterTitle}`,
        subtitle: isAllowance
          ? `${formatToman(req.payload.rials ?? 0)} · ${JALALI_MONTHS[(req.payload.jm ?? 1) - 1] ?? ""}`
          : req.payload.title ?? `#${req.payload.hashtag ?? ""}`,
        memberId: req.requesterMemberId,
        memberTitle: req.requesterTitle,
        priority: 3,
        status: "pending",
        approvalRequestId: req.id,
      });
    }

    // 3. Unpaid monthly allowances
    for (const allow of board.allowances) {
      const paid = board.allowancePayments.some(
        (p) => p.allowanceId === allow.id && p.jy === month.jy && p.jm === month.jm,
      );
      if (!paid) {
        const id = `allow-${allow.id}-${month.jy}-${month.jm}`;
        const mName = memberName(board, allow.childId);
        list.push({
          id,
          title: `واریز پول توجیبی ${mName}`,
          subtitle: formatToman(allow.monthlyRials),
          memberId: allow.childId,
          memberTitle: mName,
          priority: 4,
          status: statuses[id] ?? "pending",
        });
      }
    }

    for (const task of legacyTasks) {
      const mId = task.memberId || board.me.id;
      list.push({
        id: task.id,
        title: task.title,
        subtitle: "کار شخصی این ماه",
        memberId: mId,
        memberTitle: memberName(board, mId),
        priority: 5,
        status: statuses[task.id] ?? "pending",
        isCustom: true,
        isLegacy: true,
      });
    }

    // 4. Custom monthly tasks
    for (const ct of board.checklistTasks.filter((task) => task.jy === month.jy && task.jm === month.jm)) {
      const mId = ct.memberId;
      list.push({
        id: ct.id,
        title: ct.title,
        subtitle: "کار شخصی این ماه",
        memberId: mId,
        memberTitle: memberName(board, mId),
        priority: 5,
        status: statuses[ct.id] ?? "pending",
        isCustom: true,
        createdBy: ct.createdBy,
      });
    }

    // Sort: pending first by priority (1..5), then done, then rejected
    const rank = (s: TaskStatus) => (s === "pending" ? 0 : s === "done" ? 1 : 2);
    return list.sort((a, b) => {
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return a.priority - b.priority;
    });
  }, [board, legacyTasks, month, statuses]);

  const items = useMemo(
    () => {
      const visible = canAssign ? allItems : allItems.filter((item) => item.memberId === board.me.id);
      return selectedMember === "all"
        ? visible
        : visible.filter((item) => item.memberId === selectedMember);
    },
    [allItems, board.me.id, canAssign, selectedMember],
  );

  const doneCount = items.filter((i) => i.status === "done").length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  return (
    <div className="space-y-3">
      {canAssign ? (
        <div
          role="tablist"
          aria-label="فیلتر تسک‌های اعضای خانواده"
          className="flex gap-1 overflow-x-auto rounded-2xl border border-line/80 bg-bg/75 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedMember === "all"}
            onClick={() => setSelectedMember("all")}
            className={`press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
              selectedMember === "all"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-muted hover:text-fg"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>همه</span>
            <span className="opacity-75 tabular-nums">({formatPlain(allItems.length)})</span>
          </button>

          {board.members.map((m) => {
            const count = allItems.filter((i) => i.memberId === m.id).length;
            const active = selectedMember === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedMember(m.id);
                  setNewMemberId(m.id);
                }}
                className={`press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
                  active ? "bg-accent text-accent-fg shadow-sm" : "text-muted hover:text-fg"
                }`}
              >
                <span>{m.title}</span>
                <span className="opacity-75 tabular-nums">({formatPlain(count)})</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-sm font-medium text-muted">کارهای من · {board.me.title}</p>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          پیشرفت {selectedMember === "all" ? "کل خانواده" : memberName(board, selectedMember)}:{" "}
          {formatPlain(doneCount)} از {formatPlain(items.length)}
        </span>
        <span className="tabular-nums text-emerald-400">{formatPlain(pct)}٪</span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-track">
        <div
          className="meter-fill h-full rounded-full bg-emerald-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      {items.length === 0 ? (
        <p className="py-2 text-sm text-muted">
          برای {selectedMember === "all" ? JALALI_MONTHS[month.jm - 1] : memberName(board, selectedMember)} موردی در چک‌لیست نیست.
        </p>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
          {items.map((item) => {
            const isDone = item.status === "done";
            const isRejected = item.status === "rejected";
            return (
              <m.li
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: isDone ? 0.75 : isRejected ? 0.65 : 1, y: 0, scale: isDone ? 0.99 : 1 }}
                exit={{ opacity: 0, y: -5, scale: 0.98 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 transition-colors duration-300 ${
                  isDone
                    ? "task-strike-done border-emerald-500/30 bg-emerald-500/5"
                    : isRejected
                      ? "border-red-500/30 bg-red-500/5"
                      : "border-line bg-bg/50"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium transition-colors ${
                      isDone
                        ? "text-emerald-300/80"
                        : isRejected
                          ? "text-red-300/80"
                          : "text-fg"
                    }`}
                  >
                    <span className="task-strike-text">{item.title}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-faint tabular-nums">
                    {selectedMember === "all" ? `${item.memberTitle} · ` : ""}
                    {item.subtitle ?? ""}
                    {isRejected ? " · رد شده" : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    title="تایید / انجام شد"
                    aria-label={`تایید ${item.title}`}
                    onClick={() => {
                      if (item.approvalRequestId) {
                        void run(
                          () =>
                            reviewApprovalRequest({
                              data: { requestId: item.approvalRequestId!, decision: "approve" },
                            }),
                          "درخواست تایید و اعمال شد",
                        );
                      } else {
                        setItemStatus(item.id, "done");
                      }
                    }}
                    className={`press grid h-8 w-8 place-items-center rounded-full border transition-all ${
                      isDone
                        ? "task-check-pop border-emerald-500 bg-emerald-500 text-white shadow-sm"
                        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500 hover:text-white"
                    }`}
                  >
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    title="رد کردن"
                    aria-label={`رد ${item.title}`}
                    onClick={() => {
                      if (item.approvalRequestId) {
                        void run(
                          () =>
                            reviewApprovalRequest({
                              data: { requestId: item.approvalRequestId!, decision: "reject" },
                            }),
                          "درخواست رد شد",
                        );
                      } else {
                        setItemStatus(item.id, "rejected");
                      }
                    }}
                    className={`press grid h-8 w-8 place-items-center rounded-full border transition-all ${
                      isRejected
                        ? "border-red-500 bg-red-500 text-white shadow-sm"
                        : "border-red-500/40 bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white"
                    }`}
                  >
                    <X className="h-4 w-4 stroke-[2.5]" />
                  </button>

                  {item.isCustom &&
                  (canAssign || (item.isLegacy ? item.memberId === board.me.id : item.createdBy === board.me.id)) ? (
                    <button
                      type="button"
                      title="حذف"
                      aria-label={`حذف ${item.title}`}
                      disabled={busy}
                      onClick={() =>
                        item.isLegacy
                          ? removeLegacyTask(item.id)
                          : void run(() => deleteChecklistTask({ data: item.id }), "کار حذف شد")
                      }
                      className="press grid h-8 w-8 place-items-center rounded-full text-faint hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </m.li>
            );
          })}
          </AnimatePresence>
        </ul>
      )}

      <form onSubmit={(e) => void handleAddCustom(e)} className="flex flex-wrap items-center gap-2 pt-1">
        <input
          className="field min-w-[10rem] flex-1"
          value={newTitle}
          minLength={2}
          maxLength={60}
          placeholder="افزودن کار جدید به چک‌لیست..."
          onChange={(e) => setNewTitle(e.target.value)}
        />
        {canAssign && selectedMember === "all" && board.members.length > 1 ? (
          <select
            className="field w-28 shrink-0"
            aria-label="عضو مربوطه"
            value={newMemberId}
            onChange={(e) => setNewMemberId(e.target.value)}
          >
            {board.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="submit"
          aria-label="افزودن به چک‌لیست"
          className="press grid h-11 w-11 shrink-0 place-items-center rounded-md bg-accent text-accent-fg"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
