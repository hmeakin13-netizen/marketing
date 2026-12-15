import type { SupabaseClient } from "@supabase/supabase-js";
import { Card, LoadMore, SectionTitle, btnGhost, btnPrimary, inputCls } from "@/components/staff/ui";
import { answerQuestion, markQuestionDone } from "@/app/(app)/questions/actions";

type Q = { kind: "queue" | "activity" | "order"; id: number; text: string; why: string | null; from: string; at: string };

function ago(iso: string) {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 36e5);
  if (h < 1) return "just now";
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** The question itself in one line: the first sentence that asks something, cut short if it runs on. */
function headline(q: Q) {
  // For one of Harry's own orders, the question is what the desk wrote back, not the order.
  const text = (q.kind === "order" && q.why ? q.why : q.text).replace(/\s+/g, " ").trim();
  const asks = text.match(/[^.!?]*\?/g)?.map((x) => x.trim()).filter((x) => x.length > 8);
  const line = asks?.[0] ?? text;
  if (line.length <= 150) return line;
  return `${line.slice(0, 147).replace(/\s+\S*$/, "")}…`;
}

/** Everything the agents have asked Harry personally and are still waiting on. Answers go back to the team. */
export async function loadQuestions(supabase: SupabaseClient): Promise<Q[]> {
  const since = new Date(Date.now() - 21 * 86400000).toISOString();
  const [queue, suggestions, flags, orders] = await Promise.all([
    supabase.from("ad_research_queue").select("id, question, why, asked_by, created_at").eq("status", "open").is("assigned_to", null).order("created_at", { ascending: false }).limit(20),
    supabase.from("ad_activity").select("id, kind, summary, reason, created_at").is("handled_at", null).gte("created_at", since).eq("kind", "suggestion").ilike("summary", "Question for Harry%").order("created_at", { ascending: false }).limit(60),
    supabase.from("ad_activity").select("id, kind, summary, reason, created_at").is("handled_at", null).gte("created_at", since).eq("kind", "flag").ilike("summary", "%Harry%").order("created_at", { ascending: false }).limit(20),
    supabase.from("harry_orders").select("id, said, result, created_at").eq("status", "needs_harry").order("created_at", { ascending: false }).limit(20),
  ]);
  const activity = { data: [...(suggestions.data ?? []), ...(flags.data ?? [])] };
  const out: Q[] = [];
  for (const r of queue.data ?? []) out.push({ kind: "queue", id: r.id, text: r.question, why: r.why, from: r.asked_by ?? "team", at: r.created_at });
  // Only real questions reach Harry: an update or a heads-up with no question in it is not a question.
  for (const r of activity.data ?? []) {
    const text = String(r.summary).replace(/^Question for Harry:\s*/i, "");
    if (!text.includes("?")) continue;
    out.push({ kind: "activity", id: r.id, text, why: r.reason, from: r.kind === "flag" ? "flag" : "suggestion", at: r.created_at });
  }
  for (const r of orders.data ?? []) out.push({ kind: "order", id: r.id, text: r.said, why: r.result, from: "your order", at: r.created_at });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export async function HarryQuestions({ supabase, show = 20 }: { supabase: SupabaseClient; show?: number }) {
  const qs = await loadQuestions(supabase);
  return (
    <Card className={`mb-6 ${qs.length ? "border-sky-500/40" : "border-emerald-500/30"}`}>
      <SectionTitle>Questions for you ({qs.length})</SectionTitle>
      {qs.length === 0 ? (
        <p className="text-sm text-zinc-400">Nothing waiting on you. When a desk needs a decision only you can make, it lands here.</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {qs.slice(0, show).map((q) => (
            <li key={`${q.kind}-${q.id}`} className="py-3">
              <form action={answerQuestion}>
                <input type="hidden" name="kind" value={q.kind} />
                <input type="hidden" name="id" value={q.id} />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-medium text-zinc-100">{headline(q)}</p>
                  <div className="flex shrink-0 gap-2">
                    <button name="answer" value="Yes" className={btnPrimary}>Yes</button>
                    <button name="answer" value="No" className={btnGhost}>No</button>
                    <button formAction={markQuestionDone} formNoValidate className={btnGhost}>Done</button>
                  </div>
                </div>
                <details className="mt-1 text-xs text-zinc-500">
                  <summary className="cursor-pointer">More · {ago(q.at)}</summary>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-300">{q.text}</p>
                  {q.why ? <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400">{q.why}</p> : null}
                  <p className="mt-2">Asked by: {q.from}</p>
                  <textarea name="note" rows={2} placeholder="Type an answer in your own words, then press Send, Yes or No." className={`${inputCls} mt-2`} />
                  <button className={`${btnGhost} mt-2`}>Send answer</button>
                </details>
              </form>
            </li>
          ))}
        </ul>
      )}
      <LoadMore href={(n) => `/questions?show=${n}`} shown={Math.min(show, qs.length)} total={qs.length} />
    </Card>
  );
}
