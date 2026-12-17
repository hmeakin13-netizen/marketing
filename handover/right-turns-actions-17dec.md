# Right turns: actions approved 17 Dec 2026

## A. Wisdom briefing (Harry sends or says it)
```
Wisdom, quick one before your next callback. We looked at every call from the last 30 days. You're getting people to the call and they're showing up (16 of 23). The leak is the end of the call: 8 of 16 ended with "I'll ring you back", and none of those 8 has paid.

Real examples:
- Alexander Reid said he'd start on £497 and ring at 7pm. No link was sent, and the first chase was 23 hours later.
- Richard wanted the £497 plan. Nothing was sent for 3 days.
- Cecil said "I'll pay Friday". No link was sent, and his callback isn't on the calendar.
- Robbie was the only one who got the payment link.

New rule from today: no call ends on "I'll ring you back". Before you hang up, do ONE of these:
1. Take the card on the call (send the link while you're still talking and stay on until it's paid), or
2. Take the £100 reserve (non-refundable, comes off the first month), or
3. Book them onto my 20-minute call.
Then WhatsApp the link and a 2-line recap within 5 minutes.
If they don't qualify for the free leads, offer the £497 a month leads plan.
```

## B. Wisdom call review (new chat, Opus high)
```
Review every sales call Wisdom has had and show him where he can close more. Read CLAUDE.md in the marketing repo first, then team_playbooks standing_rules and business_facts in Supabase (project dwzjonbidydufmeymhri), and harry_orders #155 ("Right turns: sales funnel"). READ-ONLY: message no one and change nothing.

1) List every call Wisdom logged in the portal call tracker (Supabase setter_calls, plus calls and call_grades) since 9 Dec.
2) For each one, find the contact in GoHighLevel (location f9Ds82Vhe1EWVVl65VOk) and read the call recording transcript and the WhatsApp conversation before and after.
3) For each call give: outcome, the exact moment it was won or lost (quote the line), what he should have said instead (one line), and whether money or a next step was asked for before hanging up.
4) Then the top 5 patterns across all calls, each with 2 quoted examples, and a one-page "say this, not that" sheet for the 5 moments that matter most (opening, the free-leads criteria, price, "I'll think about it", the close).
Keep it kind and practical: this is coaching, not blame. Save to harry_orders (said "Wisdom call review", status 'routed', routed_to 'Apex HQ', result = the report). Tell Harry it's saved in ONE line only.
```

## C. Hot replies check (Chrome chat, logged into GHL)
```
Check every "replied and wants to talk" flag and make sure each real one gets a follow-up. Read CLAUDE.md in the marketing repo first. In Supabase (project dwzjonbidydufmeymhri), table ad_activity, find the open flags (handled_at is null) since 1 Dec whose summary says the lead replied or wants to talk (about 64 of them, 34 people).

For each person, open their conversation in GoHighLevel (Apex location f9Ds82Vhe1EWVVl65VOk) and decide:
- REAL: they asked for a call or info, or said yes, and nobody has replied or rung since.
- DONE: Wisdom or Harry already replied, rang or booked them.
- NOT REAL: auto-reply, "no thanks", STOP, wrong number or a client.
Do NOT message any lead. For each REAL one, create a GHL task assigned to Wisdom, due today, titled "Reply: [name] wants to talk", with their last message in the description. For DONE and NOT REAL, set handled_at = now() on the ad_activity row and write the reason in harry_reply.
Report in ONE short table: REAL / DONE / NOT REAL counts and the REAL names. Then tell Harry it's done in one line.
```

## D. Reconnect Stripe (Harry, 2 minutes)
1. Go to claude.ai → Settings → Connectors → Stripe → Disconnect.
2. Click Connect on Stripe again. When Stripe's login page opens, check the account name in the top-left corner. It must be the account where you see Eco Ground, JRP and Sovereign as customers, not the empty "Apex Leads" one. If it shows the wrong one, use the account switcher there to pick the right one, then Allow.
3. Tell HQ "Stripe done". HQ then checks Eco Ground's £497, the JRP and Sovereign restarts on 30 Dec, and Efficient's old £1,000.
