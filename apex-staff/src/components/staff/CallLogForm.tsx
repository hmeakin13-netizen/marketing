"use client";

import { useState } from "react";
import { CALLBACK_BY, OBJECTIONS, OFFERS, OUTCOMES, TRADES, type SetterCall } from "@/lib/staff/setterCalls";
import { logSetterCall } from "@/app/(app)/my-calls/actions";
import { SubmitButton } from "./SubmitButton";
import { inputCls, labelCls } from "./ui";

/** Pill-style radio group: one tap per answer, so a call is logged in a few taps. */
function Pills({ name, value, onChange, options, required }: { name: string; value: string; onChange: (v: string) => void; options: readonly { key: string; label: string }[]; required?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label key={o.key} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium transition ${value === o.key ? "border-emerald-400 bg-emerald-500 text-zinc-950" : "border-zinc-300 text-zinc-800 hover:bg-zinc-100"}`}>
          <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onChange(o.key)} required={required} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

const YES_NO = [
  { key: "yes", label: "Yes" },
  { key: "no", label: "No" },
] as const;
/** "Messaged, no reply yet" keeps the call out of the show rate until they answer. */
const SHOWED = [...YES_NO, { key: "dm", label: "Messaged, no reply yet" }] as const;

export function CallLogForm({ call, defaultCallback }: { call: SetterCall; defaultCallback: string }) {
  const [showed, setShowed] = useState(call.showed === null ? (call.dm_sent_at ? "dm" : "") : call.showed ? "yes" : "no");
  const [by, setBy] = useState<string>(call.callback_by ?? "us");
  const [outcome, setOutcome] = useState<string>(call.outcome ?? "");
  const [offer, setOffer] = useState<string>(call.offer ?? "");
  const [paid, setPaid] = useState(call.reserve_paid === null ? "" : call.reserve_paid ? "yes" : "no");
  const [objection, setObjection] = useState(call.objection ?? "");
  const [trade, setTrade] = useState(call.trade ?? "");
  const row = "grid gap-1 sm:grid-cols-[9rem_1fr] sm:items-center";

  return (
    <form action={logSetterCall} className="mt-3 space-y-3 border-t border-zinc-200 pt-3">
      <input type="hidden" name="id" value={call.id} />
      <div className={row}>
        <span className={labelCls}>Showed</span>
        <Pills name="showed" value={showed} onChange={setShowed} options={SHOWED} required />
      </div>
      {showed === "yes" ? (
        <>
          <div className={row}>
            <span className={labelCls}>Outcome</span>
            <Pills name="outcome" value={outcome} onChange={setOutcome} options={OUTCOMES} required />
          </div>
          <div className={row}>
            <span className={labelCls}>Offer pitched</span>
            <div className="flex flex-wrap items-center gap-2">
              <Pills name="offer" value={offer} onChange={setOffer} options={OFFERS} />
              {offer === "other" ? <input name="offer_other" defaultValue={call.offer_other ?? ""} placeholder="What was it?" maxLength={80} className={`${inputCls} !w-48`} /> : null}
            </div>
          </div>
          {outcome === "reserve" ? (
            <div className={row}>
              <span className={labelCls}>Reserve paid (£100)</span>
              <Pills name="reserve_paid" value={paid} onChange={setPaid} options={YES_NO} required />
            </div>
          ) : null}
          {outcome === "callback" ? (
            <>
              <div className={row}>
                <span className={labelCls}>Who rings back</span>
                <Pills name="callback_by" value={by} onChange={setBy} options={CALLBACK_BY} required />
              </div>
              <div className={row}>
                <span className={labelCls}>{by === "them" ? "When they said (optional)" : "Callback"}</span>
                <input name="callback_at" type="datetime-local" required={by !== "them"} defaultValue={by === "them" ? "" : defaultCallback} className={`${inputCls} !w-auto`} />
              </div>
            </>
          ) : null}
          <div className={row}>
            <span className={labelCls}>Main objection</span>
            <Pills name="objection" value={objection} onChange={setObjection} options={OBJECTIONS} />
          </div>
        </>
      ) : null}
      {showed === "dm" ? (
        <>
          <p className="text-xs text-zinc-600 sm:pl-36">Not counted as a no-show. It waits under &quot;Messaged, waiting&quot; until you log what happened.</p>
          <div className={row}>
            <span className={labelCls}>Notes (optional)</span>
            <textarea name="notes" rows={2} maxLength={600} defaultValue={call.notes ?? ""} className={inputCls} />
          </div>
          <div className="sm:pl-36">
            <SubmitButton>Save</SubmitButton>
          </div>
        </>
      ) : showed ? (
        <>
          <div className={row}>
            <span className={labelCls}>Trade</span>
            <Pills name="trade" value={trade} onChange={setTrade} options={TRADES} />
          </div>
          <div className={row}>
            <span className={labelCls}>Notes (optional)</span>
            <textarea name="notes" rows={2} maxLength={600} defaultValue={call.notes ?? ""} className={inputCls} />
          </div>
          <div className="sm:pl-36">
            <SubmitButton>Save</SubmitButton>
          </div>
        </>
      ) : null}
    </form>
  );
}
