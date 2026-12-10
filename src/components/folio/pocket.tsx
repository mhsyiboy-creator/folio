import { useState } from "react";
import { canRequestPocketMoney } from "@/lib/budget/access";
import {
  deleteAllowancePayment,
  requestAllowancePayment,
  saveAllowance,
  saveAllowancePayment,
} from "@/lib/budget/server";
import {
  formatNumber,
  formatPlain,
  formatRial,
  inJalaliMonth,
  isParent,
  JALALI_MONTHS,
  parseRials,
  sumKind,
  type Member,
  type Board,
} from "@/lib/budget/model";

export function PocketSection({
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
  const canManage = board.me.isAdmin || isParent(board.me.role);
  const canRequest = canRequestPocketMoney(board.me);
  const childViewer = canRequest;
  const children = board.members.filter((member) => member.generation === "child");
  const visible = childViewer ? children.filter((child) => child.id === board.me.id) : children;

  if (children.length === 0) {
    return <p className="text-sm text-muted">هنوز فرزندی در خانواده نیست. سرپرست از پنل، عضو را با نسل «فرزند» اضافه می‌کند.</p>;
  }

  return (
    <ul className="space-y-3">
      {visible.map((child) => {
        const allowance = board.allowances.find((item) => item.childId === child.id);
        const payments = board.allowancePayments.filter((item) => item.childId === child.id);
        const paid = payments.find((item) => item.jy === month.jy && item.jm === month.jm);
        const spent = sumKind(
          board.transactions.filter(
            (tx) =>
              tx.memberId === child.id &&
              tx.kind === "expense" &&
              tx.category === "pocket" &&
              inJalaliMonth(tx.date, month.jy, month.jm),
          ),
          "expense",
        );
        const left = (paid?.rials ?? 0) - spent;
        return (
          <li key={child.id} className="rounded-md border border-line p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{child.title}</p>
                <p className="text-xs text-faint">#پول-تو-جیبی</p>
              </div>
              <p className="text-sm tabular-nums">{allowance ? formatRial(allowance.monthlyRials) : "تعیین نشده"}</p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <p className="text-faint">واریز این ماه</p>
                <p className="mt-1 tabular-nums">{paid ? formatNumber(paid.rials) : "نشده"}</p>
              </div>
              <div>
                <p className="text-faint">خرج شده</p>
                <p className="mt-1 tabular-nums text-expense">{formatNumber(spent)}</p>
              </div>
              <div>
                <p className="text-faint">مانده</p>
                <p className={`mt-1 tabular-nums ${left < 0 ? "text-expense" : "text-income"}`}>{formatNumber(left)}</p>
              </div>
            </div>
            {allowance?.note ? <p className="mt-2 text-xs text-muted">{allowance.note}</p> : null}
            <p className="mt-2 text-xs leading-5 text-faint">خرج با دستهٔ #پول-تو-جیبی از ماندهٔ همین ماه کم می‌شود.</p>
            {paid?.note ? <p className="mt-1 text-xs text-muted">یادداشت واریز: {paid.note}</p> : null}
            {canManage ? (
              <AllowanceEditor
                key={`${child.id}-${month.jy}-${month.jm}-${paid?.id ?? "none"}`}
                childId={child.id}
                month={month}
                allowance={allowance}
                paid={paid}
                busy={busy}
                run={run}
              />
            ) : canRequest && child.id === board.me.id ? (
              <ChildAllowanceRequestForm
                month={month}
                defaultAmount={allowance?.monthlyRials}
                recipients={board.members.filter((member) => member.id !== board.me.id)}
                requests={board.approvalRequests.filter(
                  (r) => r.requestType === "allowance_request" && r.requesterMemberId === board.me.id,
                )}
                busy={busy}
                run={run}
              />
            ) : null}
            {payments.length > 0 ? (
              <ul className="mt-3 space-y-1 border-t border-line pt-2">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-2 text-xs">
                    <span>
                      {JALALI_MONTHS[payment.jm - 1]} {formatPlain(payment.jy)}
                      {payment.note ? ` · ${payment.note}` : ""}
                    </span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {formatNumber(payment.rials)}
                      {canManage ? (
                        <button
                          type="button"
                          className="text-expense"
                          disabled={busy}
                          onClick={() => void run(() => deleteAllowancePayment({ data: payment.id }), "واریز حذف شد")}
                        >
                          حذف
                        </button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-faint">هنوز واریزی ثبت نشده.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AllowanceEditor({
  childId,
  month,
  allowance,
  paid,
  busy,
  run,
}: {
  childId: string;
  month: { jy: number; jm: number };
  allowance?: Board["allowances"][number];
  paid?: Board["allowancePayments"][number];
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState(allowance ? String(allowance.monthlyRials) : "");
  const [note, setNote] = useState(allowance?.note ?? "");
  const [paidAmount, setPaidAmount] = useState(paid ? String(paid.rials) : allowance ? String(allowance.monthlyRials) : "");
  const [paidNote, setPaidNote] = useState(paid?.note ?? "");
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const monthlyRials = parseRials(amount);
          if (!monthlyRials) return;
          void run(() => saveAllowance({ data: { childId, monthlyRials, note } }), "پول تو جیبی ذخیره شد");
        }}
      >
        <input dir="ltr" inputMode="numeric" className="field text-right" value={amount} placeholder="مبلغ ماهانه" onChange={(e) => setAmount(e.target.value)} />
        <input className="field" value={note} placeholder="جزئیات، مثلاً هر جمعه" maxLength={140} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" disabled={busy} className="press h-10 w-full rounded-md border border-line text-sm disabled:opacity-50">
          ذخیره مبلغ ماهانه
        </button>
      </form>
      {allowance ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const rials = parseRials(paidAmount);
            if (!rials) return;
            void run(
              () => saveAllowancePayment({ data: { allowanceId: allowance.id, jy: month.jy, jm: month.jm, rials, note: paidNote } }),
              "واریز این ماه ثبت شد",
            );
          }}
        >
          <input dir="ltr" inputMode="numeric" className="field text-right" value={paidAmount} placeholder="مبلغ واریز این ماه" onChange={(e) => setPaidAmount(e.target.value)} />
          <input className="field" value={paidNote} placeholder="یادداشت واریز" maxLength={140} onChange={(e) => setPaidNote(e.target.value)} />
          <button type="submit" disabled={busy} className="press h-10 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
            {paid ? "ویرایش واریز این ماه" : "ثبت واریز این ماه"}
          </button>
        </form>
      ) : null}
    </div>
  );
}

function ChildAllowanceRequestForm({
  month,
  defaultAmount,
  recipients,
  requests,
  busy,
  run,
}: {
  month: { jy: number; jm: number };
  defaultAmount?: number;
  recipients: Member[];
  requests: Board["approvalRequests"];
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState(defaultAmount ? String(defaultAmount) : "");
  const [note, setNote] = useState("");
  const [recipientMemberId, setRecipientMemberId] = useState(recipients[0]?.id ?? "");
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">درخواست پول توجیبی این ماه</p>
        <span className="rounded-full bg-raised px-2 py-0.5 text-[10px] text-faint">نیاز به تایید</span>
      </div>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const rials = parseRials(amount);
          if (!rials || !recipientMemberId) return;
          void run(
            () => requestAllowancePayment({ data: { rials, jy: month.jy, jm: month.jm, note, recipientMemberId } }),
            "درخواست پول توجیبی ارسال شد",
          ).then((ok) => {
            if (ok) setNote("");
          });
        }}
      >
        {recipients.length > 0 ? (
          <label className="block">
            <span className="mb-1.5 block text-xs text-muted">درخواست برای</span>
            <select
              className="field"
              value={recipientMemberId}
              onChange={(e) => setRecipientMemberId(e.target.value)}
            >
              {recipients.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-xs text-faint">برای درخواست، یک عضو دیگر به خانواده اضافه کنید.</p>
        )}
        <input
          dir="ltr"
          inputMode="numeric"
          className="field text-right"
          value={amount}
          placeholder="مبلغ درخواستی به تومان"
          onChange={(e) => setAmount(e.target.value)}
        />
        <input
          className="field"
          value={note}
          placeholder="توضیح (اختیاری)"
          maxLength={140}
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          type="submit"
          disabled={busy || !recipientMemberId}
          className="press h-10 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50"
        >
          ارسال درخواست
        </button>
      </form>
      {requests.length > 0 ? (
        <ul className="space-y-1.5 pt-1">
          {requests.slice(0, 4).map((req) => (
            <li key={req.id} className="flex items-center justify-between gap-2 rounded-md border border-line/60 px-2.5 py-1.5 text-xs">
              <span className="tabular-nums text-muted">
                {formatRial(req.payload.rials ?? 0)} · {JALALI_MONTHS[(req.payload.jm ?? 1) - 1] ?? ""}
              </span>
              <span
                className={
                  req.status === "approved"
                    ? "text-income"
                    : req.status === "rejected"
                      ? "text-expense"
                      : "text-faint"
                }
              >
                {req.status === "approved"
                  ? "تایید و واریز شد"
                  : req.status === "rejected"
                    ? "رد شد"
                    : "در انتظار تایید"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
