import { requireStaff, isManager } from "@/lib/staff/auth";
import { loadCore } from "@/lib/staff/data";
import { rangeBounds, fmtDate, todayIso, parseRange, parseBack, rangeLabel } from "@/lib/staff/dates";
import { money, nameOf, outstanding, owed, paidTotal, computeStats } from "@/lib/staff/metrics";
import { dealPayableOn } from "@/lib/staff/pay";
import { PAYMENT_TYPE_LABEL, type CloseRow, type StaffRow } from "@/lib/staff/types";
import { addPayment, markContractSigned, updateDeal, deletePayment } from "../../actions";
import { SubmitButton } from "@/components/staff/SubmitButton";
import { Badge, Card, Field, Notice, PageHeader, RangeTabs, SectionTitle, Stat, inputCls } from "@/components/staff/ui";

export const metadata = { title: "Deals & cash | Apex Team" };

export default async function DealsPage({
  searchParams,
}: {
  searchParams: { ok?: string; error?: string; range?: string; back?: string };
}) {
  const { supabase, me } = await requireStaff();
  const range = parseRange(searchParams.range);
  const back = parseBack(searchParams.back);
  const { from, to } = rangeBounds(range, new Date(), back);
  const { staff, calls, closes } = await loadCore(supabase, from);
  const stats = computeStats(calls, closes, from, to);
  const owing = outstanding(closes);
  const today = todayIso();

  const open = closes.filter((c) => owed(c) > 0.001);
  const paid = closes.filter((c) => owed(c) <= 0.001);
  const manager = isManager(me.role);
  // Overdue first (longest overdue at the top), then anything with no due date, then by due date.
  const isLate = (c: CloseRow) => !!c.next_payment_due && c.next_payment_due < today;
  const byDue = (a: CloseRow, b: CloseRow) => (a.next_payment_due ?? "0000").localeCompare(b.next_payment_due ?? "0000");
  const late = open.filter(isLate).sort(byDue);
  const rest = open.filter((c) => !isLate(c)).sort(byDue);
  // One line per deal: who, how much, when. Everything else opens on a tap.
  const owedRow = (c: CloseRow, overdue: boolean) => (
    <Card key={c.id} className={`p-4 ${overdue ? "border-rose-300 bg-rose-50" : ""}`}>
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-zinc-900">{c.calls?.lead_name ?? "Deal"}</span>
          <span className="flex flex-wrap items-center gap-2">
            <span className={`text-lg font-semibold tabular-nums ${overdue ? "text-rose-600" : "text-zinc-900"}`}>{money(owed(c))}</span>
            {c.next_payment_due ? (
              <Badge tone={overdue ? "bad" : "default"}>{overdue ? "Overdue since " : "Due "}{fmtDate(c.next_payment_due)}</Badge>
            ) : (
              <Badge tone="bad">No due date</Badge>
            )}
            {c.contract_signed_at ? null : <Badge tone="warn">Contract not signed</Badge>}
          </span>
        </summary>
        <DealDetail c={c} staff={staff} />
        <DealActions c={c} manager={manager} canEdit={manager || c.closer_id === me.id} />
      </details>
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Deals and cash"
        subtitle={`Overdue first. Tap a deal to record a payment. Cash collected: ${rangeLabel(range, back).toLowerCase()}.`}
        action={<RangeTabs base="/deals" range={range} back={back} />}
      />
      <Notice ok={searchParams.ok} error={searchParams.error} />

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={`Cash collected, ${rangeLabel(range, back).toLowerCase()}`} value={money(stats.cash)} tone="good" />
        <Stat label="Still owed, all deals" value={money(owing.total)} />
        <Stat label="Overdue, as of today" value={money(owing.overdue)} tone={owing.overdue > 0 ? "bad" : "default"} />
        <Stat label="Due in the next 7 days" value={money(owing.dueThisWeek)} tone="warn" />
      </div>

      {open.length === 0 ? <p className="mb-8 text-sm text-zinc-600">Nothing outstanding.</p> : null}
      {late.length ? <SectionTitle>Overdue ({late.length})</SectionTitle> : null}
      <div className="mb-8 space-y-2">{late.map((c) => owedRow(c, true))}</div>
      {rest.length ? <SectionTitle>Owed, not due yet ({rest.length})</SectionTitle> : null}
      <div className="mb-8 space-y-2">{rest.map((c) => owedRow(c, false))}</div>

      <details>
        <summary className="cursor-pointer text-sm font-semibold text-emerald-700">Paid in full ({paid.length})</summary>
        <div className="mt-3 space-y-2">
          {paid.slice(0, 30).map((c) => (
            <Card key={c.id} className="p-4">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900">{c.calls?.lead_name ?? "Deal"}</span>
                  <span className="flex items-center gap-2 text-sm tabular-nums text-zinc-700">
                    {money(Number(c.deal_value))} <Badge tone="good">Paid</Badge>
                  </span>
                </summary>
                <DealDetail c={c} staff={staff} />
                <DealActions c={c} manager={manager} canEdit={manager || c.closer_id === me.id} hidePay />
              </details>
            </Card>
          ))}
        </div>
      </details>
    </>
  );
}


function CommissionStatus({ c }: { c: CloseRow }) {
  const payableOn = dealPayableOn(c);
  const left = owed(c);
  const signed = !!c.contract_signed_at;
  if (payableOn) {
    return (
      <p className="mt-1 text-xs text-emerald-700">
        ✓ Fully paid and contract signed — commission was released on {fmtDate(`${payableOn}T12:00:00Z`)} (see Invoices).
      </p>
    );
  }
  const waiting = [left > 0.001 ? `the remaining ${money(left)}` : "", !signed ? "the contract to be marked signed" : ""].filter(Boolean);
  return <p className="mt-1 text-xs text-amber-700">Commission on hold — waiting for {waiting.join(" and ")}.</p>;
}

function DealDetail({ c, staff }: { c: CloseRow; staff: StaffRow[] }) {
  return (
    <div className="mt-3">
      <p className="text-sm text-zinc-700">
        <span className="font-semibold text-emerald-700">{money(paidTotal(c))}</span> paid of {money(Number(c.deal_value))}
      </p>
      <p className="mt-1 text-xs text-zinc-600">
        Closer: {nameOf(staff, c.closer_id)} · Setter: {nameOf(staff, c.setter_id)} · {PAYMENT_TYPE_LABEL[c.payment_type]} · closed {fmtDate(c.closed_at)}
        {c.calls?.source ? ` · ${c.calls.source}` : ""}
      </p>
      <CommissionStatus c={c} />
    </div>
  );
}

function DealActions({
  c,
  manager,
  canEdit,
  hidePay,
}: {
  c: CloseRow;
  manager: boolean;
  canEdit: boolean;
  hidePay?: boolean;
}) {
  return (
    <div className="mt-3 space-y-2">
      {!c.contract_signed_at && canEdit ? (
        <form action={markContractSigned} className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <input type="hidden" name="close_id" value={c.id} />
          <Field label="Contract signed on">
            <input name="signed_on" type="date" defaultValue={todayIso()} className={inputCls} />
          </Field>
          <SubmitButton>Mark contract signed</SubmitButton>
        </form>
      ) : null}
      {!hidePay && canEdit ? (
        <details className="rounded-xl border border-zinc-200 p-3">
          <summary className="cursor-pointer text-sm font-medium text-emerald-700">＋ Record a payment</summary>
          <form action={addPayment} className="mt-3 grid gap-3 sm:grid-cols-4">
            <input type="hidden" name="close_id" value={c.id} />
            <Field label="Amount received (£)">
              <input name="amount" inputMode="decimal" required className={inputCls} placeholder={String(Math.round(owed(c) * 100) / 100)} />
            </Field>
            <Field label="Next payment due">
              <input name="next_payment_due" type="date" defaultValue={c.next_payment_due ?? ""} className={inputCls} />
            </Field>
            <Field label="Note">
              <input name="note" className={inputCls} placeholder="Stripe, bank transfer…" />
            </Field>
            <div className="flex items-end">
              <SubmitButton>Save payment</SubmitButton>
            </div>
          </form>
        </details>
      ) : null}

      <details className="rounded-xl border border-zinc-200 p-3">
        <summary className="cursor-pointer text-sm font-medium text-zinc-700">Payments & edit</summary>
        <ul className="mt-3 space-y-1 text-sm">
          {c.payments.length === 0 ? <li className="text-zinc-600">No payments yet.</li> : null}
          {c.payments
            .slice()
            .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
            .map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span className="text-zinc-700">
                  {money(Number(p.amount))} · {fmtDate(p.paid_at)}
                  {p.note ? ` · ${p.note}` : ""}
                </span>
                {manager ? (
                  <form action={deletePayment}>
                    <input type="hidden" name="payment_id" value={p.id} />
                    <button className="text-xs text-rose-600 hover:text-rose-800">remove</button>
                  </form>
                ) : null}
              </li>
            ))}
        </ul>
        {canEdit ? (
          <form action={updateDeal} className="mt-4 grid gap-3 sm:grid-cols-4">
            <input type="hidden" name="close_id" value={c.id} />
            <Field label="Deal value (£)">
              <input name="deal_value" inputMode="decimal" defaultValue={String(c.deal_value)} className={inputCls} />
            </Field>
            <Field label="Payment type">
              <select name="payment_type" defaultValue={c.payment_type} className={inputCls}>
                <option value="paid_in_full">Paid in full</option>
                <option value="deposit">Deposit</option>
                <option value="payment_plan">Payment plan</option>
              </select>
            </Field>
            <Field label="Next payment due">
              <input name="next_payment_due" type="date" defaultValue={c.next_payment_due ?? ""} className={inputCls} />
            </Field>
            <Field label="Notes">
              <input name="notes" defaultValue={c.notes ?? ""} className={inputCls} />
            </Field>
            <div className="sm:col-span-4">
              <SubmitButton>Save changes</SubmitButton>
              <span className="ml-3 text-xs text-zinc-600">Every edit is recorded in the audit trail.</span>
            </div>
          </form>
        ) : null}
      </details>
    </div>
  );
}
