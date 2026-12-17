# "Right turns": 6 research sessions to find where Apex leaks time and money

Give each one its own fresh chat, one prompt per chat. They all read the same rules and report the same way, so HQ can rank everything at the end.

| # | Chat | Model | Needs | Run by |
|---|------|-------|-------|--------|
| 1 | Right turns: whole-business audit | **Fable 5.2** | Repo + Supabase | Fri 18 Dec |
| 2 | Right turns: money leaks | Opus | Xero, Stripe, Supabase | Fri 18 Dec |
| 3 | Right turns: our sales funnel | **Fable 5.2** | GHL, Supabase, Fathom | Sat 19 Dec |
| 4 | Right turns: why some clients' ads fail | Opus | Meta ads, Supabase | Sat 19 Dec |
| 5 | Right turns: competitor ad swipe file | Opus + Chrome | Chrome (Meta Ad Library) | Sun 20 Dec |
| 6 | Right turns: why clients left | Opus | Supabase, Fathom, GHL | Sun 20 Dec |

---

## Rules (already inside every prompt below)
- Read `CLAUDE.md` in the marketing repo first. Facts live in Supabase project `dwzjonbidydufmeymhri` (`team_playbooks` keys `business_facts` and `standing_rules`).
- **READ-ONLY.** Change nothing: no ads, workflows, prices, messages or code. Never message a client or prospect.
- A "right turn" is a small change that saves money or time, or wins leads, and adds up across every client, call and day. Like UPS avoiding left turns.
- For each finding, give: **what's wrong**, the **evidence** (numbers, IDs, dates), **£ or hours a month** it costs (best estimate, labelled as an estimate), **the fix in one line**, and **effort** (minutes, hours or days).
- Rank by **£ a month ÷ effort**. Top 10 only. No waffle.
- When done, save the report as one row in `harry_orders`: `said` = "Right turns: <topic>", `status` = 'routed', `routed_to` = 'Apex HQ', `result` = the ranked top 10. Then tell Harry it's saved.

---

## 1. Whole-business audit (Fable 5.2)
```
You are auditing Apex-Leads (UK lead gen for roofers and landscapers) to find "right turns": small changes that save money or time across the whole business. Read CLAUDE.md in the marketing repo first, then the Supabase facts (team_playbooks business_facts and standing_rules). READ-ONLY: change nothing and message no one.

Look across:
- the ~26 AI desks (claude-code-remote scheduled tasks): which ones produce something Harry or a client actually uses, which overlap or duplicate, and which make noise or failure emails (e.g. the GitHub ads monitor failed every 30 mins on 16 Dec over one client)
- the portal (apex-staff/): pages nobody uses, numbers shown twice or computed differently
- data drift between tables (ad_client_profiles, retainer_clients, care_contacts, ad_daily, client_health) and CLAUDE.md
- manual jobs Harry still does by hand that a desk or workflow could do
- anything that runs, costs or alerts more often than it needs to

For each finding: what's wrong, evidence, estimated £ or hours a month, one-line fix, effort. Rank by £/month ÷ effort, top 10. Save to harry_orders (said "Right turns: whole-business audit", status 'routed', routed_to 'Apex HQ', result = your top 10) and tell Harry.
```

## 2. Money leaks (Opus)
```
Find money leaking out of Apex Leadgen Ltd. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts in Supabase (dwzjonbidydufmeymhri). READ-ONLY: change nothing and message no one.

Check, using Xero (bank transactions, bills, repeating bills, P&L) and Stripe (subscriptions, invoices, failed payments):
- every software subscription: what it costs a month, when it was last actually used, and duplicates (two tools doing one job)
- client money owed but not collected (unpaid or failed invoices, paused subs that should restart, e.g. JRP and Sovereign on 30 Dec), checked against retainer_clients
- fees: Stripe fees, bank fees, FX
- ad spend on Apex's own account that produced no booked call
- anything charged to Apex that a client should pay (clients pay their own ad spend)

For each finding: what's wrong, evidence, £ a month, one-line fix, effort. Rank by £/month ÷ effort, top 10. Save to harry_orders (said "Right turns: money leaks", status 'routed', routed_to 'Apex HQ', result = your top 10) and tell Harry.
```

## 3. Our sales funnel (Fable 5.2)
```
Find where Apex's own sales funnel leaks prospects. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts and standing_rules in Supabase (dwzjonbidydufmeymhri). READ-ONLY: change nothing and message no one.

Apex's own ads made 78 leads in 14 days at about £6.67 each. Follow them through: lead in → first message (WhatsApp AI, see harry_orders 92 to 94 and 98) → reply → call booked → showed up → closed → paid. Use GHL (location f9Ds82Vhe1EWVVl65VOk: conversations, contacts, tags, appointments, Marketing Pipeline W2ilSmqPa9y2flbkz6B0), the Supabase tables calls, setter_calls, setter_daily and sales_moves, and the Fathom call recordings.

Give the conversion rate at each step for the last 30 days and find the single biggest drop. For that drop and the next 2, find the cause from real examples (contact or conversation IDs) and the fix. Also measure: time from lead to first human call, how many leads never got called, no-show rate, and which objections lose deals on recorded calls.

For each finding: what's wrong, evidence, estimated £ a month (lost deals × £497 to £1,000), one-line fix, effort. Rank, top 10. Save to harry_orders (said "Right turns: sales funnel", status 'routed', routed_to 'Apex HQ', result = your top 10) and tell Harry.
```

## 4. Why some clients' ads fail (Opus)
```
Find why some Apex clients get cheap leads and others don't. Read CLAUDE.md in the marketing repo first, then team_playbooks and ad_client_profiles in Supabase (dwzjonbidydufmeymhri). READ-ONLY: change nothing, launch nothing, message no one.

Last 14 days, cost per lead: Efficient Roofing £10.57 (good), Eco Ground £29.64, Titan £42.31, JRP £49.48, Sovereign £282 (1 lead for £282, red, owed 30 leads in 60 days). Compare winners and losers using the Meta ads tools (ad accounts in ad_client_profiles) and the tables ad_daily, ad_tests, ad_proposals and ad_learnings:
- the ad format (video vs photo), hook, offer, form type and questions, targeting radius and audience size, placements, budget per ad set, how often ads were changed, and lead quality reported back by the client
- what Efficient does that Sovereign doesn't

Output: the top 5 differences that explain the gap (with ad IDs and numbers), then a concrete test plan for Sovereign's next 7 days. Every test must include at least one VIDEO ad and a style we haven't run before. Rank all findings by leads gained ÷ effort, top 10. Save to harry_orders (said "Right turns: client ad results", status 'routed', routed_to 'Apex HQ', result = your report) and tell Harry.
```

## 5. Competitor ad swipe file (Opus + Chrome)
```
Build Apex a swipe file of ad ideas we HAVEN'T tried. Read CLAUDE.md in the marketing repo first, then team_playbooks standing_rules (ad rules) and ad_learnings in Supabase (dwzjonbidydufmeymhri) so you know what we've already run. READ-ONLY: don't launch or change any ads, and message no one.

Use Chrome on the Meta Ad Library (facebook.com/ads/library), country UK. Search roofers, roofing repairs, landscapers, tree surgeons, plus trade lead-gen agencies. Favour ads that have run 30+ days, because long-running ads usually make money. For each strong ad, save: the advertiser, the link, how long it's been running, the format (UGC talking head, before/after, drone, text-on-video, carousel, etc.), the hook in the first 3 seconds, the offer and the call to action.

Then turn them into 20 ad concepts Apex could make for its clients, at least 12 of them VIDEO. Each concept needs: a hook line, a shot list a roofer could film on his phone in 10 minutes, on-screen text, the main copy, and which client it suits. Follow our ad rules: no prices, no invented reviews, no fake discounts, no absolute words. Also give 5 concepts for APEX'S OWN ads (aimed at tradesmen), including 2 Harry can film himself.

Save to harry_orders (said "Right turns: competitor swipe file", status 'routed', routed_to 'Apex HQ', result = the 20 + 5 concepts) and tell Harry.
```

## 6. Why clients left (Opus)
```
Find why Apex loses clients, so we stop it. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts in Supabase (dwzjonbidydufmeymhri). READ-ONLY: change nothing and message no one.

Clients who left: Nathan Hughes, Kian Fouche, Mateusz Brudecki, Dreamy Landscapes (Tamas), Elite Roofing (Sam Mccan), FG Landscaping (Florin), Michael Bond. For each one, use ad_client_profiles, retainer_clients, care_drafts, client_health, client_outcomes and ad_daily, plus GHL conversations and Fathom calls. Work out: days from signing to first lead, leads and cost per lead in the first 30 days, how fast they replied to leads, the last 3 messages before they left, and the reason they gave vs the real reason.

Find the 3 patterns behind most churn, and the early warning sign we could have caught in week 1 or 2. Then check the 6 live clients (Sovereign, Efficient, Eco Ground, JRP, Titan, Prestige) for those warning signs now.

For each finding: what's wrong, evidence, £ a month at risk, one-line fix, effort. Rank, top 10. Save to harry_orders (said "Right turns: why clients leave", status 'routed', routed_to 'Apex HQ', result = your top 10) and tell Harry.
```
