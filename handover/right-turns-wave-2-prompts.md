# Right turns wave 2: 8 research prompts (17 Dec 2026)

One prompt per fresh chat. All read-only. Each saves its report to harry_orders for Apex HQ.

## W2-1 Client speed-to-lead (Opus, high)
```
Find out whether Apex clients lose jobs AFTER the lead arrives, and what Apex could do about it. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts and standing_rules in Supabase (project dwzjonbidydufmeymhri), and harry_orders #150 ("Right turns: why clients leave"). READ-ONLY: change nothing and message no one.

Facts: clients ring leads from their own phones, so reply speed can't be seen directly. Efficient (the client who stays) chases every lead. Eco Ground went silent for 20 days. On 16 Dec Harry moved Efficient BACK from AI booking to plain lead alerts (see standing_rules), so find out why AI booking was dropped before recommending it again.

Do:
1) Per live client (Sovereign, Efficient, Eco Ground, JRP, Titan, Prestige), use client_outcomes, care_drafts, ad_daily and the GHL client sub-accounts to work out: leads → contacted → visit booked → won, and where they fall off. Use any proxy you can find (lead marked "no answer", follow-up replies, outcomes notes).
2) Research what top UK trade lead-gen agencies and GHL users do to make sure leads get called (instant text to the homeowner from the client's name, missed-call text-back, a "did you call them?" nudge to the tradesman after 15 mins, a shared inbox, a booking link in the lead alert).
3) Recommend the 3 cheapest changes that raise booked visits without Apex doing the client's selling, with the GHL workflow steps for each.

For each finding give: what's wrong, evidence, £ a month at risk or gained, a one-line fix, and effort. Rank, top 10. Save to harry_orders (said "Right turns: client speed-to-lead", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-2 Storm-trigger ads (Opus, high)
```
Design "storm-trigger" ads for Apex's roofing clients: repair ads that go live when bad weather hits a client's area. Read CLAUDE.md in the marketing repo first, then team_playbooks standing_rules (the ad rules) and ad_client_profiles in Supabase (project dwzjonbidydufmeymhri). READ-ONLY: build or launch nothing and message no one.

Roofing clients and areas are in ad_client_profiles (Sovereign = Kent, Efficient = North London, Titan = KT16 Surrey, Prestige = Newcastle/Durham).
1) Research: how much UK roof-repair demand jumps after named storms and high-wind warnings (Google Trends for "roof repair", "roof leak", "storm damage roof"; news; insurer data). How long the spike lasts, and whether Meta lead costs drop or rise.
2) Find a free, reliable trigger: the Met Office weather warnings feed or API (yellow, amber or red wind and rain by region). How to read it automatically, which regions match each client, and how often to check.
3) Design the flow: warning in a client's area → ready-made storm ad set switched ON (pre-approved by Meta, sitting paused) → budget raised in 20% steps (standing rule) → switched off X days after. Say which parts our hourly GitHub monitor (meta-ads-monitor/) could do, and which need Harry.
4) Write 3 storm ad concepts per roofing client (at least 2 VIDEO), following the ad rules: no prices, no invented claims, no absolute words.

Rank the findings by leads gained ÷ effort, top 10. Save to harry_orders (said "Right turns: storm-trigger ads", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-3 Ad Library prospecting (Opus + Chrome, high)
```
Find tradesmen who are ALREADY paying for Meta ads that look weak: warm prospects for Apex. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts in Supabase (project dwzjonbidydufmeymhri) for the offer and the one-client-per-trade-per-area rule. READ-ONLY: contact NO ONE, send nothing, change nothing.

Use Chrome on the Meta Ad Library (facebook.com/ads/library), country UK. Search roofers, landscapers, tree surgeons, driveways and fencing.
1) List 50 UK tradesmen running their own ads, skipping anyone in an area an Apex client already covers (areas in ad_client_profiles). For each: business name, Page link, town, how many ads, how long they've run, and the ad format. Score how weak the ads look (no video, stock photos, boosted posts, no lead form, ads changed every few days, nothing running 30+ days).
2) Pick the 20 best prospects (active spenders with weak ads, in decent-sized towns). For each, write a one-line personalised opener a setter could use, naming something specific about their ads. Don't send it.
3) Say how to turn this into a weekly desk (how long it takes and what to automate), and whether it's worth more than the Facebook Groups desk.

Save the 20-prospect list and the method to harry_orders (said "Right turns: Ad Library prospects", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved. No messages to anyone.
```

## W2-4 Next trade to add (Opus, high)
```
Find which trade Apex should add next. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts in Supabase (project dwzjonbidydufmeymhri). READ-ONLY.

Today: roofers, landscapers and tree surgeons. Our lead costs are in ad_daily (Efficient roofing £7.70–£10.57 is best; Sovereign roofing, JRP tree surgery and Titan cost far more).
Compare 10 UK home-improvement trades (e.g. driveways, fencing, windows and doors, solar, garden rooms, loft conversions, kitchens, plastering, gutter cleaning, artificial grass) on:
- typical job value and margin
- typical Meta lead cost (benchmarks, agency case studies, our own data where we have it)
- seasonality (does it fill January to March when roofing and gardens are slow?)
- how many tradesmen there are and whether they can afford £497–£1,000 a month
- how many competing lead-gen agencies already target them
Score each on value to Apex = (job value × close rate) ÷ lead cost, then adjust for seasonality and how easy it is to sell. Recommend the top 2, with 3 ad angles each and one test using £150 of Apex's own spend.

Save to harry_orders (said "Right turns: next trade", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-5 Google reviews engine for clients (Opus, high)
```
Design a simple way to get Apex clients more Google reviews, because review count hits ad trust and lead cost. Read CLAUDE.md in the marketing repo first, then ad_client_profiles and ad_learnings in Supabase (project dwzjonbidydufmeymhri). READ-ONLY: message no one.

1) For each live client (Sovereign, Efficient, Eco Ground, JRP, Titan, Prestige), check their Google Business Profile, Checkatrade and Facebook reviews: count, rating and the date of the latest one. ad_learnings 1932 says Prestige may be "Prestige Roofing And Building NE Ltd" on Checkatrade (10/10 from 55 reviews), but Michael says he has few reviews, so flag the match and don't assume it.
2) Design a review request flow inside each client's GHL sub-account: when a job is marked won, send a short text with the client's Google review link, with one reminder. Give the exact GHL steps, and keep the opt-out (legal requirement).
3) Show where real reviews could go into ads (review-screenshot ads are allowed only for real reviews).
Rank by effect on lead cost ÷ effort, top 10. Save to harry_orders (said "Right turns: reviews engine", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-6 Feed booked and won jobs back to Meta (Fable 5.2, high)
```
Work out how to send each client's lead outcomes (contacted, booked, won, junk) from GHL back to Meta, so Meta optimises for real customers and not form-fillers. Read CLAUDE.md in the marketing repo first, then ad_client_profiles and standing_rules in Supabase (project dwzjonbidydufmeymhri). READ-ONLY: set nothing up and message no one.

Facts: each client has its own GHL sub-account (IDs in ad_client_profiles notes) and its own Meta ad account and Page. Sovereign and Eco Ground's ad accounts already have a "Conversions API System User". The setup is Meta's Conversion Leads optimisation (CRM events via the Conversions API).
1) Check each client's current state: is there a dataset or pixel, is the CAPI user assigned, and does GHL already have a native Meta CAPI or "Conversion Leads" integration we can switch on?
2) Spell out the exact steps per client, including which GHL pipeline stage maps to which Meta event, and how many events Meta needs before the optimisation unlocks (it has a minimum volume).
3) Say honestly whether our volumes (3 to 25 leads a week per client) are enough, and if not what to do instead (e.g. optimise on "contacted" first).
Top 10 findings with effort. Save to harry_orders (said "Right turns: Meta conversion feedback", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-7 What the guarantee costs us (Opus, high)
```
Work out what Apex's lead guarantees really cost and whether to change them. Read CLAUDE.md in the marketing repo first, then team_playbooks business_facts, retainer_clients and ad_client_profiles in Supabase (project dwzjonbidydufmeymhri). READ-ONLY: change nothing and message no one.

The plans: Growth £497 (no guarantee), Pro £1,000 (30 qualified leads in 60 days), Executive £1,500 (45 in 60). Free work runs until the guarantee is met. Sovereign is at 10 of 30 on day 41 and got a free month. Titan and Prestige are on trials.
1) For every client ever on a guarantee: how many free months or credits we gave, and hours of extra work (from ad_activity, care_drafts and business_facts). Put a £ figure on it.
2) Model it: at our real lead costs per trade, what share of Pro clients will hit 30 in 60 on £20 a day? (30 leads ÷ 60 days × lead cost vs £1,200 of ad spend.) Show where the guarantee is impossible to hit, e.g. at £40 a lead you need £1,200 of spend at exactly £40.
3) Compare 5 UK or US lead-gen agency guarantees (pay per lead, a performance guarantee, booked-appointment guarantees) and what they put in the small print.
4) Recommend changes: lead caps, a minimum ad spend tied to the guarantee, "qualified" defined in writing, trade-specific targets. Say which existing contracts need updating.
Top 10 with £ impact. Save to harry_orders (said "Right turns: guarantee cost", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```

## W2-8 Client results report (Opus, high)
```
Design a monthly "your results" report that proves Apex's value to each client in pounds, so they stay. Read CLAUDE.md in the marketing repo first, then client_outcomes, ad_daily, care_drafts and standing_rules in Supabase (project dwzjonbidydufmeymhri), and harry_orders #150 (why clients leave). READ-ONLY: send nothing and message no one.

We already send Sunday reports automatically (care desk). Read what they say now, then:
1) Design a one-screen monthly report: leads, cost per lead, visits booked, jobs won, £ won, and £ won per £1 spent (Apex fee + ad spend). Plus "what we changed this month" and "next month's plan".
2) The missing data is job values: clients rarely tell us. Design the easiest way to collect them (a 1-tap text "Did you win it? Roughly how much?" after each lead, in GHL) and where they'd be stored.
3) Draft the report for Efficient, using its real numbers as the example, and show how a weak month (Sovereign) should be framed honestly without losing the client.
4) Say what the portal Portal dev chat should build, and what the care desk should send.
Top 10 with effort. Save to harry_orders (said "Right turns: client results report", status 'routed', routed_to 'Apex HQ', result = report), then tell Harry it's saved.
```
