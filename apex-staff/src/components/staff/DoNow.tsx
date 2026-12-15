"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export interface DoNowItem {
  key: string;
  tag: "Urgent" | "Today" | "This week";
  text: string;
  why: string;
  href: string;
  /** A verb, never just "Open": "Reply to John", "Approve 4 messages". */
  button: string;
}

const TAG: Record<DoNowItem["tag"], string> = {
  Urgent: "bg-rose-100 text-rose-700",
  Today: "bg-amber-100 text-amber-700",
  "This week": "bg-zinc-100 text-zinc-700",
};

/** Tick-box list for the day. Ticks are kept on this device until tomorrow; a task also drops off by itself once it is dealt with. */
export function DoNow({ items, day, footer }: { items: DoNowItem[]; day: string; footer?: { text: string; href: string } | null }) {
  const store = `apex-do-now-${day}`;
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      setDone(JSON.parse(window.localStorage.getItem(store) ?? "[]"));
    } catch {
      /* private window: ticks just don't persist */
    }
  }, [store]);
  const toggle = (key: string) =>
    setDone((cur) => {
      const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
      try {
        window.localStorage.setItem(store, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  const ticked = items.filter((i) => done.includes(i.key)).length;

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-600">Do now</h2>
        <p className="text-sm tabular-nums text-zinc-700">{items.length ? `${ticked} of ${items.length} done` : "All clear"}</p>
      </div>
      {items.length === 0 ? <p className="text-sm text-zinc-600">Nothing needs you right now.</p> : null}
      <ul className="divide-y divide-zinc-200">
        {items.map((i) => {
          const isDone = done.includes(i.key);
          return (
            <li key={i.key} className="flex items-center gap-3 py-3">
              <input type="checkbox" checked={isDone} onChange={() => toggle(i.key)} aria-label={`Done: ${i.text}`} className="h-5 w-5 shrink-0 accent-emerald-500" />
              <div className={`min-w-0 flex-1 ${isDone ? "opacity-50" : ""}`}>
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-900">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TAG[i.tag]}`}>{i.tag}</span>
                  <span className={isDone ? "line-through" : ""}>{i.text}</span>
                </p>
                <p className="mt-0.5 truncate text-xs text-zinc-600">{i.why}</p>
              </div>
              <Link href={i.href} className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400">
                {i.button}
              </Link>
            </li>
          );
        })}
      </ul>
      {footer ? (
        <p className="mt-3 border-t border-zinc-200 pt-3 text-sm">
          <Link href={footer.href} className="text-zinc-600 hover:text-zinc-900">{footer.text}</Link>
        </p>
      ) : null}
    </div>
  );
}
