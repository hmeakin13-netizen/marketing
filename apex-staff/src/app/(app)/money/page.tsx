import { requireRole } from "@/lib/staff/auth";
import { fmtDate, todayIso } from "@/lib/staff/dates";
import { money } from "@/lib/staff/metrics";
import { SubmitButton } from "@/components/staff/SubmitButton";
import { Badge, Card, Field, Notice, PageHeader, SectionTitle, Stat, inputCls } from "@/components/staff/ui";
import { editMoneyMove, tickMoneyMove } from "./actions";

export const metadata = { title: "When to move money | Apex Team" };

interface MoneyMove {
  id: string;
  due_on: string;
  sort: number;
  kind: "setup" | "money_in" | "keep" | "pay_me" | "move";
  step: string;
  amount: number | null;
  done_at: string | null;
}

const day = (iso: string) => fmtDate(`${iso}T12:00:00Z`);
const total = (rows: MoneyMove[]) => rows.reduce((n, r) => n + Number(r.amount ?? 0), 0);

export default async function MoneyPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  // Admin only, on the page and in the table's own access rules.
  const { supabase } = await requireRole("admin");
  const { data, error } = await supabase.from("money_moves").select("*").order("due_on").order("sort").limit(500);
  const rows = (data ?? []) as MoneyMove[];
  const today = todayIso();
  const todo = rows.filter((r) => !r.done_at);
  const done = rows.filter((r) => r.done_at).reverse();

  // The month being worked on: the month of the next payday still to do, or else the current one.
  const month = (todo.find((r) => r.kind === "pay_me")?.due_on ?? today).slice(0, 7);
  const pay = rows.filter((r) => r.kind === "pay_me" && r.due_on.startsWith(month));
  const monthName = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "Europe/London" });
  const next = todo[0];

  return (
    <>
      <PageHeader title="When to move money" subtitle="Work down the list and tick each one off. Only you can see this page." />
      <Notice ok={searchParams.ok} error={searchParams.error ?? (error ? `The list could not be loaded: ${error.message}` : undefined)} />

      <div className="mb-6 grid grid-cols-2 gap-4">
        <Stat label={`To you in ${monthName}, if everyone pays`} value={money(total(pay))} />
        <Stat label="Moved to you so far" value={money(total(pay.filter((r) => r.done_at)))} tone="good" />
      </div>

      <div className="mb-8 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-medium">If someone pays late, don&apos;t move any later amounts until their money is in Revolut.</p>
        <p className="mt-1 font-medium">Never take money out of Ads to pay yourself or the bills.</p>
      </div>

      <SectionTitle>To do ({todo.length})</SectionTitle>
      {todo.length === 0 && !error ? <p className="mb-8 text-sm text-zinc-600">Nothing left to move.</p> : null}
      <div className="mb-8 space-y-2">
        {todo.map((r) => (
          <Card key={r.id} className={`p-4 ${r.kind === "pay_me" ? "border-emerald-300 bg-emerald-50" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-zinc-600">{day(r.due_on)}</span>
                  {r.due_on < today ? <Badge tone="bad">Late</Badge> : r.due_on === today ? <Badge tone="warn">Today</Badge> : null}
                  {r.id === next?.id ? <Badge tone="info">Next</Badge> : null}
                  {r.kind === "pay_me" ? <Badge tone="good">Your pay</Badge> : null}
                </div>
                <p className="mt-1 font-medium text-zinc-900">{r.step}</p>
              </div>
              {r.amount !== null ? <span className="text-xl font-semibold tabular-nums text-zinc-900">{money(Number(r.amount))}</span> : null}
              <form action={tickMoneyMove}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="done" value="yes" />
                <SubmitButton>Done</SubmitButton>
              </form>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-medium text-zinc-600">Change amount or date</summary>
              <form action={editMoneyMove} className="mt-3 flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={r.id} />
                <Field label="Amount (£)">
                  <input name="amount" inputMode="decimal" defaultValue={r.amount ?? ""} className={inputCls} />
                </Field>
                <Field label="Date">
                  <input name="due_on" type="date" required defaultValue={r.due_on} className={inputCls} />
                </Field>
                <SubmitButton>Save</SubmitButton>
              </form>
            </details>
          </Card>
        ))}
      </div>

      {done.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-emerald-700">Done ({done.length})</summary>
          <div className="mt-3 space-y-2">
            {done.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 flex-1 basis-56 text-sm text-zinc-700">
                    {day(r.due_on)}: {r.step}
                  </p>
                  {r.amount !== null ? <span className="tabular-nums text-zinc-900">{money(Number(r.amount))}</span> : null}
                  <form action={tickMoneyMove}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="done" value="no" />
                    <button type="submit" className="text-sm font-medium text-zinc-600 underline">
                      Not done
                    </button>
                  </form>
                </div>
              </Card>
            ))}
          </div>
        </details>
      ) : null}
    </>
  );
}
