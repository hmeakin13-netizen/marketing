"use client";

import { useState } from "react";
import { logOutcome } from "@/app/actions";
import { SubmitButton } from "./SubmitButton";
import { Field, inputCls } from "./ui";
import { needsRecording } from "@/lib/staff/recording";

export function OutcomeForm({ callId, existingNotes }: { callId: string; existingNotes: string | null }) {
  const [outcome, setOutcome] = useState("");
  const [paymentType, setPaymentType] = useState("paid_in_full");

  const options = [
    { v: "closed", label: "Closed ✅", cls: "border-emerald-300 text-emerald-700" },
    { v: "follow_up", label: "Showed – follow up", cls: "border-sky-300 text-sky-700" },
    { v: "lost", label: "Showed – lost", cls: "border-zinc-300 text-zinc-700" },
    { v: "no_show", label: "No show", cls: "border-rose-300 text-rose-700" },
    { v: "cancelled", label: "Cancelled", cls: "border-zinc-300 text-zinc-600" },
  ];

  return (
    <form action={logOutcome} className="space-y-4">
      <input type="hidden" name="call_id" value={callId} />
      <input type="hidden" name="outcome" value={outcome} />

      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            onClick={() => setOutcome(o.v)}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${o.cls} ${
              outcome === o.v ? "bg-zinc-100 ring-2 ring-zinc-300" : "hover:bg-zinc-100"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>

      {outcome === "closed" ? (
        <div className="grid gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 sm:grid-cols-2">
          <Field label="Deal value (£)">
            <input name="deal_value" inputMode="decimal" required placeholder="3000" className={inputCls} />
          </Field>
          <Field label="How was it paid?">
            <select
              name="payment_type"
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value)}
              className={inputCls}
            >
              <option value="paid_in_full">Paid in full</option>
              <option value="deposit">Deposit (balance to come)</option>
              <option value="payment_plan">Payment plan</option>
            </select>
          </Field>
          <Field label={paymentType === "paid_in_full" ? "Cash collected (£) — blank = full amount" : "Cash collected today (£)"}>
            <input name="cash_collected" inputMode="decimal" placeholder={paymentType === "paid_in_full" ? "" : "500"} className={inputCls} />
          </Field>
          {paymentType !== "paid_in_full" ? (
            <Field label="Next payment due">
              <input name="next_payment_due" type="date" className={inputCls} />
            </Field>
          ) : null}
          <label className="flex items-center gap-2 text-sm text-zinc-800 sm:col-span-2">
            <input type="checkbox" name="contract_signed" className="accent-emerald-500" />
            Contract signed today (commission is released once this is ticked and the full payment is in)
          </label>
          <Field label="Monthly retainer (£), if they're staying on" className="sm:col-span-2">
            <input name="monthly_retainer" inputMode="decimal" className={inputCls} placeholder="1000 — leave blank if it's a one-off" />
          </Field>
        </div>
      ) : null}

      {outcome ? (
        <>
          {needsRecording(outcome) ? (
            <Field label="Fathom recording link * (required)">
              <input
                name="recording_url"
                type="url"
                required
                className={inputCls}
                placeholder="https://fathom.video/share/…"
              />
            </Field>
          ) : (
            <Field label="Fathom recording link (optional)">
              <input name="recording_url" type="url" className={inputCls} placeholder="https://fathom.video/share/…" />
            </Field>
          )}
          <Field label={needsRecording(outcome) ? "Call notes * (required)" : "Notes (optional)"}>
            <textarea
              name="notes"
              rows={3}
              required={needsRecording(outcome)}
              defaultValue={existingNotes ?? ""}
              className={inputCls}
              placeholder="What was discussed, objections, what they decided, next steps…"
            />
          </Field>
          <SubmitButton>Save outcome</SubmitButton>
        </>
      ) : (
        <p className="text-xs text-zinc-600">Pick what happened on the call.</p>
      )}
    </form>
  );
}
