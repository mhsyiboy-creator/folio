import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { m } from "motion/react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { LoginCard } from "@/components/folio/login-card";
import { MotionCollapse, MotionDetails } from "@/components/ui/motion-details";
import {
  addCategory,
  addMember,
  deleteCategory,
  joinHousehold,
  loadAdminFeedback,
  loadBoard,
  refreshInvite,
  removeMember,
  renameHousehold,
  requestProfileChange,
  reviewApprovalRequest,
  setGoal,
  updateCategory,
  updateMember,
} from "@/lib/budget/server";
import { notifyUserAction } from "@/lib/notifications";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  JALALI_MONTHS,
  TITLE_SUGGESTIONS,
  formatRial,
  isParent,
  parseRials,
  type Board,
  type FeedbackNote,
  type Generation,
  type Role,
} from "@/lib/budget/model";

function messageOf(err: unknown) {
  return err instanceof Error && err.message ? err.message : "کاری انجام نشد. دوباره تلاش کنید.";
}

export function PanelRoute() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <main className="mx-auto min-h-screen w-full max-w-lg px-4 py-6 text-sm text-muted">در حال بارگذاری پنل…</main>;
  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <LoginCard />
      </main>
    );
  }
  return (
    <main className="mx-auto min-h-screen w-full max-w-lg px-4 pb-12">
      <UserPanel userId={user.id} />
    </main>
  );
}

function UserPanel({ userId }: { userId: string }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadBoard()
      .then((next) => {
        if (live) setBoard(next);
      })
      .catch((err: unknown) => {
        if (live) setError(messageOf(err));
      });
    return () => {
      live = false;
    };
  }, [userId]);

  async function run(task: () => Promise<Board>, ok: string) {
    setBusy(true);
    setError("");
    try {
      setBoard(await task());
      setFlash(ok);
      notifyUserAction(ok);
      return true;
    } catch (err) {
      const msg = messageOf(err);
      setError(msg);
      notifyUserAction("خطا در انجام عملیات", msg, "warning");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!board) return <p className="py-8 text-sm text-muted">{error || "در حال چیدن پنل…"}</p>;
  const parent = isParent(board.me.role);

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32 }}
      className="space-y-4 pt-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-faint">پنل کاربری</p>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-semibold">{board.me.title}</h1>
            {board.me.isAdmin ? (
              <span className="rounded-full bg-income/15 px-2.5 py-0.5 text-xs font-medium text-income">ادمین کل</span>
            ) : null}
          </div>
        </div>
        <Link to="/" className="press h-10 rounded-md border border-line px-3 text-sm leading-10">
          دفتر
        </Link>
      </div>
      {(error || flash) && <p className={`text-sm ${error ? "text-expense" : "text-income"}`}>{error || flash}</p>}
      <section className="rounded-card border border-line bg-surface p-4">
        <p className="text-sm text-muted">
          {board.me.generation === "child" ? "فرزند" : "والد"} · {parent ? "سرپرست" : "عضو"}
          {board.me.isAdmin ? " · ادمین" : ""} · {board.household.name}
        </p>
        <p className="mt-2 text-xs leading-5 text-faint">
          {board.me.isAdmin
            ? "شما ادمین هستید و می‌توانید نقش‌ها را تغییر دهید و درخواست‌های تغییر نام، نقش یا هشتگ اعضا را تایید کنید."
            : "تغییر نام، نقش یا هشتگ‌های شما پس از ارسال به ادمین و تایید او اعمال می‌شود."}
        </p>
      </section>
      {board.me.isAdmin ||
      parent ||
      board.me.generation === "parent" ||
      board.approvalRequests.some(
        (request) => request.recipientMemberId === board.me.id && request.requestType === "allowance_request",
      ) ? (
        <AdminApprovals board={board} busy={busy} run={run} />
      ) : null}
      {board.me.isAdmin ? <AdminFeedback /> : null}
      <SelfProfileSection board={board} busy={busy} run={run} />
      <Members board={board} busy={busy} run={run} />
      {parent ? <HouseholdSettings board={board} busy={busy} run={run} /> : <JoinBox busy={busy} run={run} />}
      <Categories board={board} busy={busy} run={run} />
    </m.div>
  );
}

function Members({
  board,
  busy,
  run,
}: {
  board: Board;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const parent = isParent(board.me.role);
  const [title, setTitle] = useState("فرزند");
  const [generation, setGeneration] = useState<Generation>("child");
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <h2 className="font-medium">اعضای خانواده</h2>
      <p className="mt-1 text-xs leading-5 text-faint">
        کسی که با کد دعوت می‌آید والد است تا قسط والدین را ببیند. اگر فرزند است، نسل را عوض کنید. پول تو جیبی فقط برای فرزند است.
      </p>
      <ul className="mt-3 space-y-3">
        {board.members.map((member) => (
          <MemberEditor key={member.id} board={board} memberId={member.id} busy={busy} run={run} />
        ))}
      </ul>
      {parent ? (
        <form
          className="mt-4 space-y-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => addMember({ data: { title, generation } }), "عضو اضافه شد");
          }}
        >
          <input className="field" value={title} maxLength={24} onChange={(e) => setTitle(e.target.value)} aria-label="عنوان عضو" />
          <div className="flex flex-wrap gap-2">
            {TITLE_SUGGESTIONS.map((item) => (
              <button key={item} type="button" className="press h-9 rounded-full border border-line px-3 text-xs" onClick={() => setTitle(item)}>
                {item}
              </button>
            ))}
          </div>
          <select className="field" value={generation} onChange={(e) => setGeneration(e.target.value as Generation)}>
            <option value="child">فرزند</option>
            <option value="parent">والد</option>
          </select>
          <button type="submit" disabled={busy} className="press h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
            افزودن عضو
          </button>
        </form>
      ) : null}
    </section>
  );
}

function MemberEditor({
  board,
  memberId,
  busy,
  run,
}: {
  board: Board;
  memberId: string;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const member = board.members.find((item) => item.id === memberId);
  const [title, setTitle] = useState(member?.title ?? "");
  const [role, setRole] = useState<Role>(member?.role ?? "member");
  const [generation, setGeneration] = useState<Generation>(member?.generation ?? "parent");
  const [confirm, setConfirm] = useState(false);
  if (!member) return null;
  const parent = isParent(board.me.role);
  return (
    <li className="rounded-md border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{member.title}</p>
        {member.isAdmin ? (
          <span className="rounded-full bg-income/15 px-2 py-0.5 text-[11px] font-medium text-income">ادمین</span>
        ) : null}
      </div>
      <p className="text-xs text-faint">
        {member.generation === "child" ? "فرزند" : "والد"} · {member.role === "parent" ? "سرپرست" : "عضو"}
        {member.isMe ? " · من" : ""}
        {member.linked ? "" : " · بدون حساب"}
      </p>
      {board.me.isAdmin || parent ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => updateMember({ data: { id: member.id, title, role, generation } }), "عضو ذخیره شد");
          }}
        >
          <input className="field" value={title} maxLength={24} onChange={(e) => setTitle(e.target.value)} aria-label="عنوان" />
          <div className="grid grid-cols-2 gap-2">
            <select
              className="field"
              value={generation}
              disabled={!board.me.isAdmin}
              onChange={(e) => setGeneration(e.target.value as Generation)}
              aria-label="نسل"
            >
              <option value="parent">والد</option>
              <option value="child">فرزند</option>
            </select>
            <select
              className="field"
              value={role}
              disabled={!member.linked || !board.me.isAdmin}
              onChange={(e) => setRole(e.target.value as Role)}
              aria-label="دسترسی"
            >
              <option value="parent">سرپرست</option>
              <option value="member">عضو</option>
            </select>
          </div>
          {!board.me.isAdmin ? (
            <p className="text-[11px] text-faint">تغییر نقش اعضا فقط توسط ادمین کل انجام می‌شود.</p>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="press h-10 flex-1 rounded-md bg-accent text-sm text-accent-fg disabled:opacity-50">
              ذخیره
            </button>
            {!member.isMe ? (
              <button
                type="button"
                className="press h-10 rounded-md border border-line px-3 text-sm text-expense"
                disabled={busy}
                onClick={() => {
                  if (!confirm) {
                    setConfirm(true);
                    return;
                  }
                  void run(() => removeMember({ data: member.id }), "عضو حذف شد");
                }}
              >
                {confirm ? "حذف با تراکنش‌ها؟" : "حذف"}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </li>
  );
}

function HouseholdSettings({
  board,
  busy,
  run,
}: {
  board: Board;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(board.household.name);
  const [goalName, setGoalName] = useState(board.goal.name);
  const [goalAmount, setGoalAmount] = useState(board.goal.targetRials ? String(board.goal.targetRials) : "");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  return (
    <section className="space-y-4 rounded-card border border-line bg-surface p-4">
      <h2 className="font-medium">خانواده و هدف</h2>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => renameHousehold({ data: name }), "نام ذخیره شد");
        }}
      >
        <input className="field" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} aria-label="نام خانواده" />
        <button type="submit" disabled={busy} className="press h-10 w-full rounded-md border border-line text-sm disabled:opacity-50">
          ذخیره نام
        </button>
      </form>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const targetRials = parseRials(goalAmount);
          if (!targetRials) return;
          void run(() => setGoal({ data: { name: goalName || "هدف خانواده", targetRials } }), "هدف ذخیره شد");
        }}
      >
        <input className="field" value={goalName} placeholder="نام هدف" maxLength={40} onChange={(e) => setGoalName(e.target.value)} />
        <input dir="ltr" inputMode="numeric" className="field text-right" value={goalAmount} placeholder="مبلغ هدف به تومان" onChange={(e) => setGoalAmount(e.target.value)} />
        {board.goal.targetRials > 0 ? <p className="text-xs text-faint">هدف فعلی {formatRial(board.goal.targetRials)}</p> : null}
        <button type="submit" disabled={busy} className="press h-10 w-full rounded-md border border-line text-sm disabled:opacity-50">
          ذخیره هدف
        </button>
      </form>
      <div>
        <p className="text-sm text-muted">کد دعوت</p>
        <p dir="ltr" className="mt-1 text-center text-2xl font-semibold tracking-[0.28em]">
          {board.household.inviteCode}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            className="press h-10 rounded-md border border-line text-sm"
            onClick={() => void navigator.clipboard?.writeText(board.household.inviteCode).then(() => setCopied(true))}
          >
            {copied ? "کپی شد" : "کپی"}
          </button>
          <button type="button" disabled={busy} className="press h-10 rounded-md border border-line text-sm disabled:opacity-50" onClick={() => void run(() => refreshInvite(), "کد تازه ساخته شد")}>
            کد تازه
          </button>
        </div>
      </div>
      <JoinBox busy={busy} run={run} code={code} setCode={setCode} />
    </section>
  );
}

function JoinBox({
  busy,
  run,
  code,
  setCode,
}: {
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
  code?: string;
  setCode?: (value: string) => void;
}) {
  const [local, setLocal] = useState("");
  const value = code ?? local;
  const update = setCode ?? setLocal;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => joinHousehold({ data: value }), "به خانواده پیوستید");
      }}
    >
      <input
        dir="ltr"
        className="field text-center tracking-[0.2em]"
        value={value}
        placeholder="کد دعوت"
        onChange={(e) => update(e.target.value.toUpperCase())}
        aria-label="کد دعوت"
      />
      <button type="submit" disabled={busy} className="press h-10 w-full rounded-md border border-line text-sm disabled:opacity-50">
        پیوستن به خانواده دیگر
      </button>
    </form>
  );
}

function Categories({
  board,
  busy,
  run,
}: {
  board: Board;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [label, setLabel] = useState("");
  const [tag, setTag] = useState("");
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const parent = isParent(board.me.role);
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      {!board.me.isAdmin ? (
        <span className="mb-1 inline-block rounded-full bg-raised px-2 py-0.5 text-[10px] font-medium text-faint">
          نیاز به تایید
        </span>
      ) : null}
      <h2 className="font-medium">دسته‌ها و هشتگ‌ها</h2>
      <p className="mt-1 text-xs leading-5 text-faint">دستهٔ تازه در جستجو با هشتگش پیدا می‌شود. پول تو جیبی از قبل #پول-تو-جیبی است.</p>
      <ul className="mt-3 space-y-2">
        {board.categories.map((category) => (
          <CategoryRow key={category.id} category={category} parent={parent} isAdmin={board.me.isAdmin} busy={busy} run={run} />
        ))}
        {board.categories.length === 0 ? <li className="text-sm text-muted">هنوز دستهٔ سفارشی ندارید.</li> : null}
      </ul>
      <form
        className="mt-4 space-y-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => addCategory({ data: { kind, label, hashtag: tag || label } }),
            board.me.isAdmin ? "دسته اضافه شد" : "درخواست افزودن هشتگ برای تایید ادمین ارسال شد",
          ).then((ok) => {
            if (ok) {
              setLabel("");
              setTag("");
            }
          });
        }}
      >
        <input className="field" value={label} placeholder="نام دسته" maxLength={24} onChange={(e) => setLabel(e.target.value)} />
        <input className="field" value={tag} placeholder="هشتگ، مثلاً مدرسه" maxLength={32} onChange={(e) => setTag(e.target.value)} />
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as "expense" | "income")}>
          <option value="expense">هزینه</option>
          <option value="income">درآمد</option>
        </select>
        <button type="submit" disabled={busy} className="press h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
          افزودن هشتگ
        </button>
      </form>
    </section>
  );
}

function CategoryRow({
  category,
  parent,
  isAdmin,
  busy,
  run,
}: {
  category: Board["categories"][number];
  parent: boolean;
  isAdmin: boolean;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [label, setLabel] = useState(category.label);
  const [tag, setTag] = useState(category.hashtag);
  const [kind, setKind] = useState(category.kind);
  const [open, setOpen] = useState(false);
  const editPanelId = `category-edit-${useId()}`;
  return (
    <li className="rounded-md border border-line p-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={editPanelId}
        className="flex w-full items-center justify-between text-sm"
        onClick={() => setOpen((value) => !value)}
      >
        <span>{category.label}</span>
        <span className="flex items-center gap-2 text-xs text-faint">
          #{category.hashtag}
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 transition-transform duration-[240ms] motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      <MotionCollapse open={open} id={editPanelId} className="mt-2">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () => updateCategory({ data: { id: category.id, kind, label, hashtag: tag } }),
              isAdmin ? "دسته ذخیره شد" : "درخواست ویرایش هشتگ برای تایید ادمین ارسال شد",
            );
          }}
        >
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="نام دسته" />
          <input className="field" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="هشتگ" />
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value as "expense" | "income")}>
            <option value="expense">هزینه</option>
            <option value="income">درآمد</option>
          </select>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="press h-10 flex-1 rounded-md bg-accent text-sm text-accent-fg disabled:opacity-50">
              ویرایش
            </button>
            {parent ? (
              <button
                type="button"
                disabled={busy}
                className="press h-10 rounded-md border border-line px-3 text-sm text-expense"
                onClick={() => void run(() => deleteCategory({ data: category.id }), "دسته حذف شد")}
              >
                حذف
              </button>
            ) : null}
          </div>
        </form>
      </MotionCollapse>
    </li>
  );
}


function formatApprovalSummary(req: Board["approvalRequests"][number]) {
  if (req.requestType === "allowance_request") {
    const monthName = JALALI_MONTHS[(req.payload.jm ?? 1) - 1] ?? "";
    const note = req.payload.note ? ` · ${req.payload.note}` : "";
    return `درخواست پول توجیبی: ${formatRial(req.payload.rials ?? 0)} (${monthName})${note}`;
  }
  if (req.requestType === "category_add") {
    return `افزودن هشتگ جدید: «${req.payload.label ?? ""}» (#${req.payload.hashtag ?? ""})`;
  }
  if (req.requestType === "category_update") {
    return `ویرایش هشتگ: «${req.payload.label ?? ""}» (#${req.payload.hashtag ?? ""})`;
  }
  const roleLabel = req.payload.role === "parent" ? "سرپرست" : "عضو";
  const genLabel = req.payload.generation === "child" ? "فرزند" : "والد";
  return `تغییر نام و نقش به: «${req.payload.title ?? ""}» (${genLabel} · ${roleLabel})`;
}

function statusBadge(status: Board["approvalRequests"][number]["status"]) {
  if (status === "approved") {
    return <span className="rounded-full bg-income/15 px-2 py-0.5 text-[11px] text-income">تایید شده</span>;
  }
  if (status === "rejected") {
    return <span className="rounded-full bg-expense/15 px-2 py-0.5 text-[11px] text-expense">رد شده</span>;
  }
  return <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-muted">در انتظار تایید</span>;
}

function AdminApprovals({
  board,
  busy,
  run,
}: {
  board: Board;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const parentViewer = board.me.role === "parent" || board.me.generation === "parent";
  const visibleReqs = board.me.isAdmin
    ? board.approvalRequests
    : parentViewer
      ? board.approvalRequests.filter((r) => r.requestType === "allowance_request")
      : board.approvalRequests.filter(
          (r) => r.requestType === "allowance_request" && r.recipientMemberId === board.me.id,
        );
  const pending = visibleReqs.filter((r) => r.status === "pending");
  const reviewed = visibleReqs.filter((r) => r.status !== "pending").slice(0, 5);
  if (!board.me.isAdmin && pending.length === 0 && reviewed.length === 0) return null;

  return (
    <section id="tag-approvals" className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">
          {board.me.isAdmin
            ? "درخواست‌های تایید ادمین"
            : parentViewer
              ? "تایید درخواست پول توجیبی"
              : "درخواست‌های پول توجیبی خطاب به شما"}
        </h2>
        {pending.length > 0 ? (
          <span className="rounded-full bg-expense/15 px-2.5 py-0.5 text-xs font-medium text-expense">
            {pending.length} در انتظار
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs leading-5 text-faint">
        {board.me.isAdmin
          ? "درخواست‌های نام، نقش، هشتگ و پول توجیبی را اینجا بررسی کنید."
          : "درخواست پول توجیبی که برای شما فرستاده شده را اینجا بررسی کنید."}
      </p>

      {pending.length === 0 ? (
        <p className="mt-3 text-sm text-muted">درخواست در انتظار تاییدی وجود ندارد.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {pending.map((req) => (
            <li key={req.id} className="rounded-md border border-line bg-bg/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{req.requesterTitle}</span>
                {statusBadge(req.status)}
              </div>
              <p className="mt-1 text-xs leading-5 text-muted">{formatApprovalSummary(req)}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => reviewApprovalRequest({ data: { requestId: req.id, decision: "approve" } }),
                      "درخواست تایید و اعمال شد",
                    )
                  }
                  className="press h-9 rounded-md bg-accent text-xs font-medium text-accent-fg disabled:opacity-50"
                >
                  تایید و اعمال
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => reviewApprovalRequest({ data: { requestId: req.id, decision: "reject" } }),
                      "درخواست رد شد",
                    )
                  }
                  className="press h-9 rounded-md border border-line text-xs text-expense disabled:opacity-50"
                >
                  رد درخواست
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {reviewed.length > 0 ? (
        <MotionDetails
          className="fold mt-3"
          summaryClassName="flex cursor-pointer items-center justify-between gap-2 py-2 text-xs text-faint"
          summary={
            <>
              سوابق بررسی‌شده اخیر
              <ChevronDown className="fold-chev h-4 w-4 shrink-0" aria-hidden="true" />
            </>
          }
        >
          <ul className="mt-2 space-y-2">
            {reviewed.map((req) => (
              <li key={req.id} className="flex items-center justify-between gap-2 rounded-md border border-line/60 px-3 py-2 text-xs">
                <span className="truncate text-muted">
                  {req.requesterTitle}: {formatApprovalSummary(req)}
                </span>
                {statusBadge(req.status)}
              </li>
            ))}
          </ul>
        </MotionDetails>
      ) : null}
    </section>
  );
}

function AdminFeedback() {
  const [notes, setNotes] = useState<FeedbackNote[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    let live = true;
    let inFlight = false;
    async function refreshNotes() {
      if (!live || document.hidden || inFlight) return;
      inFlight = true;
      try {
        const items = await loadAdminFeedback();
        if (live) {
          setNotes(items);
          setError("");
        }
      } catch (err: unknown) {
        if (live) setError(messageOf(err));
      } finally {
        inFlight = false;
        if (live) setLoading(false);
      }
    }

    refresh.current = () => void refreshNotes();
    void refreshNotes();
    const timer = window.setInterval(() => void refreshNotes(), 2000);
    function onVisibilityChange() {
      if (!document.hidden) void refreshNotes();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      live = false;
      refresh.current = () => {};
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">ایده‌ها و بازخوردها</h2>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-raised px-2.5 py-0.5 text-xs text-muted tabular-nums">
            {notes.length}
          </span>
          <button
            type="button"
            onClick={() => refresh.current()}
            aria-label="تازه‌سازی بازخوردها"
            className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2 text-xs text-muted hover:text-fg"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            تازه‌سازی
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-expense">{error}</p>
      ) : null}
      {loading && notes.length === 0 ? (
        <p className="mt-2 text-sm text-muted">در حال دریافت بازخوردها…</p>
      ) : !error && notes.length === 0 ? (
        <p className="mt-2 text-sm text-muted">هنوز بازخوردی دریافت نشده است.</p>
      ) : notes.length > 0 ? (
        <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto">
          {notes.map((note) => (
            <li key={note.id} className="rounded-xl border border-line bg-bg/50 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate font-medium text-fg">
                  {note.senderTitle} · {note.householdName}
                </span>
                <time className="shrink-0 text-faint">{note.createdAt}</time>
              </div>
              <p dir="auto" className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted">
                {note.message}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SelfProfileSection({
  board,
  busy,
  run,
}: {
  board: Board;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(board.me.title);
  const [role, setRole] = useState<Role>(board.me.role);
  const [generation, setGeneration] = useState<Generation>(board.me.generation);
  const myRequests = board.approvalRequests.filter((r) => r.requesterMemberId === board.me.id);

  return (
    <section className="rounded-card border border-line bg-surface p-4">
      {!board.me.isAdmin ? (
        <span className="mb-1 inline-block rounded-full bg-raised px-2 py-0.5 text-[10px] font-medium text-faint">
          نیاز به تایید
        </span>
      ) : null}
      <h2 className="font-medium">تغییر نام و نقش من</h2>
      <p className="mt-1 text-xs leading-5 text-faint">
        {board.me.isAdmin
          ? "چون ادمین هستید، تغییرات نام و نقش شما بلافاصله ذخیره می‌شود."
          : "برای تغییر نام یا نقش خودتان درخواست بفرستید تا پس از تایید ادمین اعمال شود."}
      </p>
      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => requestProfileChange({ data: { title, role, generation } }),
            board.me.isAdmin ? "پروفایل شما ذخیره شد" : "درخواست تغییر نام و نقش برای تایید ادمین ارسال شد",
          );
        }}
      >
        <input
          className="field"
          value={title}
          maxLength={24}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="نام نمایشی شما"
          aria-label="نام من"
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            className="field"
            value={generation}
            onChange={(e) => setGeneration(e.target.value as Generation)}
            aria-label="نسل من"
          >
            <option value="parent">والد</option>
            <option value="child">فرزند</option>
          </select>
          <select
            className="field"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            aria-label="نقش درخواستی"
          >
            <option value="parent">سرپرست</option>
            <option value="member">عضو</option>
          </select>
        </div>
        <button type="submit" disabled={busy} className="press h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
          {board.me.isAdmin ? "ذخیره فوری" : "ارسال درخواست تایید به ادمین"}
        </button>
      </form>

      {!board.me.isAdmin && myRequests.length > 0 ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-xs font-medium text-muted">درخواست‌های من</p>
          <ul className="space-y-2">
            {myRequests.slice(0, 5).map((req) => (
              <li key={req.id} className="flex items-center justify-between gap-2 rounded-md border border-line/60 px-3 py-2 text-xs">
                <span className="truncate text-muted">{formatApprovalSummary(req)}</span>
                {statusBadge(req.status)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
