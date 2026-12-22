# Apex-Leads

UK lead generation for outdoor and home-improvement trades, run by Harry (Apex Leadgen Ltd). We run Facebook and Instagram ads for trades firms and send the enquiries to their phone, or book the quote visits for them.

## Read these first
This file holds no prices, client names or IDs, because they change weekly and copies here went out of date. The live versions are in Supabase project `dwzjonbidydufmeymhri`:
- `team_playbooks`, key `standing_rules`: what we may and may not do. The newest line wins.
- `team_playbooks`, key `business_facts`: offer, clients, team, IDs, links, dates.
- `ad_client_profiles` (status live or onboarding) and `care_contacts`: the current clients.
- `harry_orders`: Harry's orders and unfinished jobs.

If this file and the database disagree, the database is right. Tell Harry so this file gets fixed.

## Replying to Harry
He dictates by voice, is busy, and skims. Lead with a one-line verdict, then key numbers (stat tiles or a bold line), then short bullets under emoji + bold headers. Keep to one topic and about 3 screens at most. Give a one-line why, use a pros and cons table for decisions, and end with tick-box next steps with deadlines. Be blunt and push him. If he sounds overwhelmed, give him one thing. Plain UK English.

## Working
- Act on clear instructions. Do what was asked; list other problems you notice at the end and leave them alone.
- Only say something is done after reading it back live, because false "done" messages have cost real money. If you could not check it, say so.
- Check ad numbers against `ad_daily` and GHL before sending them, and do not contradict earlier advice without saying what changed.
- When Harry gives a fact or decision, write it to the database, because the scheduled desks and other chats cannot see this conversation.
- When a connector cannot do something in GHL or Meta, do it in Chrome rather than writing click-by-click steps for him.

## Needs Harry's yes first
- Any message to a client, lead or prospect: he approves the exact text.
- Pushing to `claude/init-marketing-repo-wEaa9` (the production branch), or publishing the website or a draft GHL workflow.
- Spending above a client's daily cap, or any new paid tool.
- Deleting data.

Opt-out wording on texts is covered in `standing_rules` section 7. Never put keys or tokens in chat, prompts or this repo.

## Things you can't see from the code
- `apex-staff/` is the team portal, on Vercel project `marketing-apex-staff`. A push does not always deploy, so check that the deployment went live.
- `meta-ads-monitor/` runs hourly as a GitHub Action. Its client list is `meta-ads-monitor/config/clients.json` and is updated by hand.
- About 26 scheduled tasks run the AI desks. They read the database, so a rule changed there reaches them on their next run.
- Clone with `GIT_LFS_SKIP_SMUDGE=1` unless you need the media files.

## Chats
- Apex HQ: day-to-day running, desks and data fixes. Apex Clients & Onboarding: adding, setting up and removing clients. Apex Ads: writing, launching and testing ads. Apex Portal dev: the portal.
- Keep chats short. Before closing one, save its facts and decisions to the database and its unfinished jobs to `harry_orders` (status `routed`, routed_to `Apex HQ`), then start a fresh one with the same name.
