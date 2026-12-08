# PROMPT: Build "booked quote visits" for Apex clients (paste all of this into a new chat)

You're working for Harry at Apex-Leads (Apex Leadgen Ltd). We run Facebook lead ads for UK outdoor trades. First read `CLAUDE.md` in the repo, plus `team_playbooks` keys `business_facts` and `standing_rules` in Supabase project `dwzjonbidydufmeymhri`. Newest lines win.

## Why we're doing this
On 8 Dec we researched three competitors: Hazelbridge, Strive Online and Junior Media. They all get their client leads from Meta instant forms, the same as us. Two of them (Strive and Junior Media) don't hand clients a list of names. They message every lead within minutes, qualify them and **book a quote visit into the client's calendar**. Our leads go to the client to chase, and many go cold. We're going to close that gap.

## House rules (don't break these)
- Nothing is sent to a real lead, client or prospect until Harry has approved the exact wording. Messages to clients are signed "the Apex Leads team", never "Harry".
- Never remove the SMS/WhatsApp opt-out wording (legal requirement).
- Clients do NOT get GHL or the GHL app. Everything must work without the client logging in to GHL.
- Money is very tight. Don't add any paid tool, number or plan without Harry's yes. Use what we already pay for (GHL, Google).
- Write every change and decision into `standing_rules` (append a dated line) and log changes to `ad_activity`. Don't leave them only in this chat.
- Plain UK English, short.

## What already exists (check each one first, don't rebuild it)
- GHL Apex sub-account `f9Ds82Vhe1EWVVl65VOk`.
  - Conversation AI agent "TEST - Efficient Roofing lead qualifier" (id `GXc8RcYKsnovcTqA3c2C`): Mode OFF, no channels.
  - It saves to the contact fields AI Lead result, AI Service, AI Timing, AI Job size, AI Unqualified reason, AI Job notes, Postal Code and Street Address.
- The 27 Nov plan (agreed, not built): copy the YLQ AI qualifier into Apex on its own WhatsApp number. Client homeowner leads get tagged on the way in (`sov-lead`, `eff-lead`, `egs-lead`, `jrp-lead`). The AI speaks as that client and only switches on for those tags, **never** for Apex's own trade leads (they have their own AI pre-qualifier, `urAwugBJki84vP0AFPko`; leave it alone).
- YLQ sub-account `iTU4VMwPDAP7zkXuOo0Q` has a working AI qualifier and a WhatsApp number. Copy from it; don't change it.
- Our own sales calls already run a "reply YES to confirm" workflow ("Call confirm: reply YES or setter cancels"). Copy that pattern.
- Client Meta ad accounts: Sovereign 2051994528838795, Efficient 1726310475597012, Eco Ground 2545632992580003.

## The build, in order

### Step 0 (URGENT, do first): Check that client lead alerts actually fire
Each client has their own GHL sub-account, and their Facebook leads land there:
- Sovereign: "sovereign roofing" `IEKLanrm8nNniAItqSTb`
- Efficient: "efficient roofing and building" `PpRjOfSkKo1i3E7YPW1q`
- Eco Ground: **"Worcester"** `4xx1hAWyr6N1fggNXe3i`
- JRP: "JRP Landscape & Gardening" `qDbnbd2w3lcRTgp83XSe`

On 8 Dec, an Eco Ground lead (Kewal Singh Sahans, 18:56, "EGS form", form id `1715781389893065`) messaged Eco's Facebook page saying he'd filled in the form. He was in GHL, but it isn't clear Jim or Serron were alerted. The same goes for Richard Ellis (8 Dec 14:40) and Lak (7 Dec 22:20). The workflow API is blocked for these sub-accounts, so this has to be checked in the GHL screen.

For **each** client sub-account above:
1. Automation → Workflows: find the lead alert workflow(s). Write down the name, Published or Draft, the trigger (and which Facebook form(s) it's set to), and the action (SMS / email / WhatsApp, and to which number or address).
2. Open Execution logs and search for the last 3 Facebook leads in that sub-account. Did each one enter the workflow? Did the alert step succeed, fail or get skipped? Note the reason.
3. For Eco Ground, check Kewal Singh Sahans, Richard Ellis and Lak by name.
4. If the trigger is tied to one particular form, check it includes the form each client's live ads use now. Eco's is "EGS form" `1715781389893065`. For the others, get the form from the newest contact's attribution (Form Name / Form Id).
5. If an alert didn't fire, **tell Harry straight away**: which client, which leads missed, and why. Don't change the workflow until Harry says yes, unless the fix is only adding the missing form to the trigger. In that case, do it and tell him.

Update 8 Dec 19:10: Eco's alert DOES work. It's sent from the **Apex** sub-account by SMS to Jim and Serron (Kewal's alert went at 19:06, about 10 minutes after the lead). So for each client, also check the Apex sub-account's workflows, not just the client's own. Bug to fix: the alert text shows "Job: Full garden makeover**null**", so an empty merge field sits after the job answer. Remove it from the SMS step (and check the other clients' alert templates for the same thing). This is a safe text-only fix; do it and tell Harry.

Also, two Eco leads messaged the page within 20 seconds of submitting the form. Open the "EGS form" in Meta (Page → Instant forms) and check the completion screen's button. If it sends people to Messenger or the Page, tell Harry; it probably needs changing to "View website" or "Call business".

### Step 1: Find out how client leads reach GHL today
For each live client (Sovereign, Efficient, Eco Ground, JRP), report:
- Does each Facebook lead land as a contact in the client's own sub-account (see Step 0), in the Apex one, or both? Through which integration or workflow? This matters for the AI plan: the 27 Nov plan assumed the Apex sub-account, so say which one the AI and calendar should live in.
- Which tag or source marks it as that client's?
- What alert does the client get at the moment?

Write this down before changing anything. If client leads don't reach GHL, stop and tell Harry. Everything below depends on it.

### Step 2: Instant message to every client lead (no ad changes)
- Draft one first message per client, sent as the client's business. Example shape only; Harry approves the real words:
  > "Hi {first name}, thanks for your enquiry with {Client business}. Is it OK to give you a quick call about your {job} today? If it's easier, send a couple of photos of the job here. Reply STOP to opt out."
- Send it within 1 minute of the lead, 8am to 9pm. Overnight leads get it at 8am.
- **Show Harry the drafts and wait for his yes before anything goes live.**
- Test on Harry's own number only, using a test tag such as `ai-test-sov`.

### Step 3: AI qualifier and quote-visit booking (start with Sovereign, then Efficient)
- The AI asks three things only: what the job is, the postcode, and how soon (ASAP / within a month / just planning). It never quotes a price.
- If the lead is in the area and wants it within a month, the AI offers **two visit slots** and books one.
- **Calendar without giving the client GHL:**
  1. In GHL, make a calendar "Sovereign quote visits", assigned to an Apex GHL user whose Google account is connected.
  2. The client shares their own Google Calendar with that Google account, with "Make changes to events" permission (step-by-step below).
  3. In GHL, set the client's shared calendar as both the conflict calendar (so their busy times block slots) and the calendar bookings are written to (so the visit appears on their phone).
  4. Ask the client which days and hours they quote, and set those as the availability.
  5. If a client doesn't use Google Calendar (iPhone only, paper diary): no sync. Use fixed quoting windows they give us, and send them a text and an email for every booking.
- **Confirmation:** text the homeowner the day before, at about 8am: "Reply YES to confirm your visit from {Client} tomorrow at {time}." No reply within a few hours → alert Harry or the client to ring them. Don't cancel automatically.
- **Chasing leads who don't reply:** 1st message at minute 1. If no reply after 2 hours, one follow-up. Next morning, one last message. Then stop. That's 3 messages at most, all with opt-out wording.
- **AI phone calls (Harry wants this later):** GHL Voice AI can ring leads who don't reply. It costs per minute, so **don't switch it on**. Write down what it would cost for about 40 leads a month and give that to Harry.
- Run the full test with Harry acting as the homeowner on his own number, from first message to booked visit to confirmation. Only then ask Harry before going live for Sovereign.

### Step 4: Step-by-step for clients to share their calendar (James at Efficient first, then Rob/Bobby)
Write a short, friendly guide (signed "the Apex Leads team") that works on a phone:
1. Open Google Calendar on a computer, or calendar.google.com in a phone browser with "Desktop site" ticked (the app can't share calendars).
2. Settings (cog) → pick your calendar on the left → "Share with specific people" → Add people.
3. Enter our email `{Apex Google account Harry chooses}` → permission "Make changes to events" → Send.
4. Reply to us with the days and hours you like to do quotes, e.g. Mon–Fri 8am to 5pm, Sat morning.
5. That's it. New visits will appear in your calendar with the customer's name, number, address and job.

Harry approves this before it's sent.

### Step 5: Client call-back playbook (a designed page, not a text dump)
Harry wants something that looks professional, not another plain list. Build it as a proper page (Artifact) in plain UK English, one screen per section, clean layout, phone-friendly. Content:
- **Ring within 5 minutes.** Every minute costs you the job. If you can't talk, send the "I'll ring you at {time}" text.
- **First call under 3 minutes:** confirm the job, ask for photos on WhatsApp, book the visit there and then by offering two times.
- **No answer:** ring again the same day, text, ring the next morning, then leave it.
- **After the quote:** chase twice, and give a "price valid until" date.
- **Job done:** send a Google review request the same day.
- **Tell us** which leads turned into jobs (one tap or reply). That's how we make the ads better for you.

Show Harry the page before it goes to any client.

### Step 6: Watch competitors' client ads in the Meta Ad Library (needs a logged-in browser)
Our Ad Library tool only shows headlines and dates. Facebook blocks the previews unless you're logged in. Open each link below in the logged-in browser (country GB, all ads). For each page, look at the **active ads first, then the oldest still running** (the longest runners are the winners).

Pages:
- Hazelbridge client, Wood Lane Treeworks: https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=591799804008674
- Hazelbridge client, Treemendous: https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=104220071098513
- Strive Online client, CDS Tree Services: https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=2472366622809309
- Strive Online client, Barbizon Trees: https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=1102318236298061
- Junior Media client, C. Richards & Son (roofer): https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=1222140740978284
- Junior Media client, Excellence2U (conservatory roofs): https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=GB&view_all_page_id=105536521751251

For each ad, write down:
- the full primary text, headline and button
- video or photo
- for video: length, what's on screen in the first 3 seconds, who's talking, captions yes/no, any on-screen text
- where it goes (instant form or a website; if it's a form, open it but **don't submit it**, and write down every question)
- start date

Then sum up per agency in 5 lines: what their winning client ads have in common, and what we should copy (the angle, hook and structure only; never their words or footage). Save it to `ad_activity` (kind `research`, client_name `Apex`) and show Harry.

Don't like, comment, message or submit anything.

## Done means
- A table per client: how leads arrive, the tag, the status of the instant message (draft / approved / live), the calendar status, the AI status.
- Everything waiting on Harry listed as plain yes/no questions.
- Decisions added to `standing_rules` and changes logged in `ad_activity`.
