# Apex-Leads: handover for every Claude chat

## How to talk to Harry (every reply, every chat)
- **Start with a one-line verdict.** The answer first, before anything else.
- **Numbers at the top:** as coloured stat tiles, or a bold number line (e.g. **12 leads · £21.93 each · 3 live ads**).
- **Emoji + bold headers** for each section. Use **lots of bold** for the words that matter.
- **Bullets, never long paragraphs.**
- **One topic per message.**
- **One-line "why"** under any recommendation or change.
- **Max ~3 screens.** Cut anything he doesn't need.
- **Decisions get a pros/cons table.**
- **Push hard (10/10):** say plainly what he should do and why; don't hedge.
- **If he sounds overwhelmed, shrink to ONE thing.**
- **End every reply with a tick-box list of next steps with deadlines** (e.g. "- [ ] Send Resend key, by Fri 18 Dec").

Read this first. It tells a new chat what the business is, where everything lives and how Harry wants to work. The live source of truth for facts is the database (below); this file says where to look.

## The business (19 Nov 2026)
- Apex-Leads (Apex Leadgen Ltd): UK lead generation for outdoor trades (tree surgeons first, then roofers and landscapers). Owner: Harry. US (Florida) launch planned.
- Offer (25 Nov 2026): three plans, no setup fee. Growth £497/month (no guarantee), Pro £1,000/month (30 qualified leads in 60 days), Executive £1,500/month (45 in 60 days). Client pays their own ad spend (from £10, £20 or £30 a day by plan) direct to Meta and owns the Page, ad account and data. Free work until a guarantee is met. Rolling monthly, 7 days' notice. One client per trade per 10 to 15 km area.
- Live clients (16 Dec 2026): Sovereign Roofing and Building (Kent; Rob and Bobby Friend; this month free, next payment 30 Dec), Efficient Roofing (North London; James O'Leary; Growth £497/month; appointments client), Eco Ground Solutions (West Midlands landscaper; Jim Parry and Serron Harewood), JRP Landscape and Gardening (Jamie; tree surgeon), Titan Roofing (Shaun; free trial, 10 qualified leads). Gone: Nathan Hughes, Kian Fouche, Mateusz Brudecki (all 16 Dec), Dreamy Landscapes, Elite Roofing (Sam Mccan), FG Landscaping (Florin), Michael Bond.
- Team (commission, 16 Dec 2026): Wisdom Tambula is the only setter (Saagar and Kyle have left) and closes free-leads prospects himself on the 20 minute call; closer Dan Ries; Harry closes too.
- Full facts: Supabase table `team_playbooks`, key `business_facts`. Current rules and orders: key `standing_rules` (newest lines win).

## Where everything lives
- **Supabase** project `dwzjonbidydufmeymhri`: clients (`ad_client_profiles`, `retainer_clients`, `care_contacts`), ads (`ad_proposals`, `ad_tests`, `ad_daily`, `ad_activity`), desks (`ad_agents`, `ad_agent_events`, `ad_research_queue`), Harry's orders and answers (`harry_orders`), client care (`care_drafts`, `client_health`, `client_outcomes`), sales (`calls`, `sales_drafts`, `sales_moves`, `setter_daily`), staff (`staff`).
- **Team portal**: `apex-staff/` (Next.js on Vercel project `marketing-apex-staff`). Pages read the tables above. Questions for Harry show on the portal home.
- **Meta ads monitor**: `meta-ads-monitor/` (hourly GitHub Action). Client list in `meta-ads-monitor/config/clients.json`.
- **AI desks**: about 26 scheduled tasks (claude-code-remote triggers) running about 58 roles. Each prompt starts with a CURRENT CLIENTS paragraph that makes it read clients from the database. The Ops Auditor and Portal Checker runs at 06:25 and 13:25 London and flags drift.
- **GoHighLevel** location `f9Ds82Vhe1EWVVl65VOk`; Marketing Pipeline `W2ilSmqPa9y2flbkz6B0`. Client lead alerts are GHL workflows Harry builds.
- **Meta ad accounts**: Sovereign 2051994528838795, Efficient 1726310475597012, Eco Ground 2545632992580003, Apex own 27050808927935172, ParCases (Harry's old account) 4568991166708743.
- **Production branch**: `claude/init-marketing-repo-wEaa9` (default). Push there only with Harry's yes.

## How Harry works
- He voice-dictates, is busy and direct. Reply short, plain UK English, lead with the answer, no waffle. Act on clear instructions instead of asking again.
- Never message clients or prospects without his approval. Never remove the SMS or email opt-out (legal requirement).
- Client ads (changed 12 Dec 2026, locked: only Harry can change): AI presenters and AI video are allowed; seasonal and winter offers allowed (e.g. "winter prices are lower than spring"). Still no prices, no invented reviews, ratings or qualifications, no fake was/now discounts, no absolute words (never, every, all, nobody). Full rule: standing_rules.
- When he gives facts or decisions, write them into the database (business_facts or standing_rules) so the desks pick them up. Do not leave them only in chat.

## Which chat does what
- **Apex HQ** (Claude Code): day-to-day running, the AI desks, data fixes, Harry's questions.
- **Apex Clients & Onboarding** (Claude Code): adding, setting up and removing clients (profiles, contacts, ad accounts, GHL alerts, money list).
- **Apex Ads** (Claude Code): writing, launching and testing ads for every client and Apex.
- **Apex Portal dev** (Claude Code, Fable): building portal features (Add client form, simpler dashboard).
- When a chat gets long, start a fresh one with the same name: memory lives in this file and the database, not in the chat.
- claude.ai Projects for thinking and writing: Business plan and money, Sales and hiring, Ad copy and creative.
- Supabase and Meta ads tools are pre-approved in .claude/settings.json; pick Auto mode in the chat's mode dropdown for fewer prompts.
