# Decisions log
One line per decision: date, decision, why. Newest first.

| Date | Decision | Why |
|---|---|---|
| 2026-11-29 | Step 4: payments recorded by owner, manager, cashier; per-garage setting "Mechanics can record payments" (off by default, owner can switch on) for garages where mechanics collect money. Receipt = the same private link (no PDF); due reminders shared from the garage's phone; 2 reviewed parts. | Owner's choices; works for one-person and bigger garages |
| 2026-11-29 | Job photos: private bucket, path `<garage>/<job>/<photo>.jpg`, storage rules check the path against the user's garages; shrunk on the phone (1280 px, JPEG ~300 KB, no location data); 10-minute signed links; 20 per job. Photos are not shown on the customer link page yet (would need server-side signing). | Privacy, small uploads on weak internet |
| 2026-11-29 | Estimate link page = **plain HTML with no JavaScript** (Next.js route handler in `apps/web`), about 4 KB, strict security headers (no scripts allowed, no referrer, noindex). GET never changes anything (WhatsApp/Viber previews only read); Approve/Call are form posts. | Opens fast on any phone; safe with link previews |
| 2026-11-29 | Two public database functions, `get_job_by_token` and `respond_to_estimate`, are SECURITY DEFINER and callable without login **on purpose** (advisor warning 0028 expected). They check a 256-bit token and return a fixed, minimal set of fields; 33 tests. | The vehicle owner has no account |
| 2026-11-29 | Vercel Hobby (free) is used only for development. Before the pilot: paid plan or another host (owner decides; commercial use isn't allowed on Hobby). | No legal risk |
| 2026-11-29 | `react-dom` pinned to 19.3.0 with `react` (npm overrides). | One consistent React pair across app and web |
| 2026-11-29 | Audit trail skips rows removed because the whole garage is deleted (the garage row is gone, so there is nothing to log against). Deletes by staff are still audited. | Garage deletion must work |
| 2026-11-29 | Job money and status rules live twice (TypeScript in `packages/core/src/jobs.ts`, SQL triggers) with matching tests. Totals, job numbers, estimate version and approval are set only by the database. Any total change = new estimate version, so an earlier approval shows "changed since approval". | Server never trusts the app; trust in the bill |
| 2026-11-29 | Step 3 dates are shown relative ("आज १५:३०", "२ दिन अघि") so no AD date appears in the UI; the BS date converter is built with receipts (Step 4). | Rule 3 (BS in UI) without blocking Part A |
| 2026-11-29 | Step 3: estimate link is shared by the garage from its own phone (Android share sheet: WhatsApp/Viber/SMS), no SMS provider needed; built in 3 reviewed parts (A job cards, B link page + approval, C photos); line prices suggested from the garage's past jobs; all staff may set prices (audited). | Owner's choices |
| 2026-11-29 | Step 2 security rules read the user's garages **once per query** (`private.my_org_ids()` + `= any`) instead of a check per row. Search with 20,000 vehicles in one garage: ~650 ms → 21–44 ms; 200 vehicles: 1–5 ms. Same 36 security tests pass. Use this pattern for all new org tables. | Built for scale |
| 2026-11-29 | `global_vehicles` has RLS on and **no policies** on purpose (apps can't read or write it; only server triggers do). The advisor's INFO note about it is expected. | Privacy: nothing shown across garages |
| 2026-11-29 | Plate normalizer exists twice (TypeScript for the app/offline, SQL for the server), kept identical by one shared fixture (90 cases) that CI runs against both. | Same rules everywhere; server never trusts the app |
| 2026-11-29 | Step 2: new vehicle needs **plate + phone + name**; SMS reminder consent asked at add (off by default, who/when stored); each vehicle silently linked to `global_vehicles` by plate (no personal data, nothing shown across garages until consent-based history). | Owner's choices |
| 2026-11-29 | **SMS channel is an open major decision**: whether to use bulk SMS at all and, if yes, which provider. Decide before Step 5 (reminders) and before real logins in the pilot. **Not Twilio for production** (too expensive); Twilio is acceptable for testing only. Code stays behind our own `messaging` interface. | Owner's decision; cost and reach decide it |
| 2026-11-29 | Dev login = fixed **test phone numbers** (no SMS sent) + a Postgres Send-SMS hook `private.dev_block_sms` that refuses every other number. Prod gets the real SMS provider and neither of these. Hosted auth settings live in the dashboard for now (steps in `docs/setup-accounts.md`). | No cost, no real people in dev (rule 11) |
| 2026-11-29 | Supabase dev project is `merogarage` (Seoul, ap-northeast-2), used as **dev**. Create **prod in Mumbai** before the pilot (lower latency from Nepal). | Region can't be changed after creation |
| 2026-11-29 | Helpers and trigger functions moved to a non-API `private` schema (advisor lint 0029). The 4 remaining callable SECURITY DEFINER RPCs (create_garage, invite_member, accept_invites, set_member_active) are intentional, permission-checked and covered by tests (26/26 pass on dev). | Least exposure |
| 2026-11-29 | **Product name: MeroGarage** (मेरो ग्यारेज). Scope: vehicles only (bikes → cars, EVs, fleets, parts, reports). Trademark/domain check pending (owner). | Owner's choice; clear to garages |
| 2026-11-29 | Non-vehicle repair (phone, AC, appliances…) belongs to the sister project **SajiloKaam**. MeroGarage will connect to it later through a clean API and shared design rules; separate databases. | Owner's choice; keeps each product focused |
| 2026-11-29 | zod upgraded to v4 (fixes a high-severity memory issue). 3 moderate audit findings remain in Expo's build tooling (minimatch, dev-time only); accepted; CI fails only on high/critical. | Security with no app breakage |
| 2026-11-29 | React pinned to Expo's version via npm overrides (one copy only). | Prevents native build errors |
| 2026-11-29 | Nepali-first app language with an English switch. | Owner's choice; best for garage owners/mechanics |
| 2026-11-29 | Pilot starts with **two-wheeler workshops**; cars/EVs follow (design stays generic). | Owner's choice; 80%+ of vehicles; simplest v1 |
| 2026-11-29 | Who onboards pilot garages: decide before Step 7. | Owner's choice |
| 2026-11-29 | Owner already has GitHub/Supabase/Vercel/Expo accounts and creates the projects; Claude gives exact steps. | Owner's choice; owner keeps credentials |
| 2026-11-29 | **Claude is PM + architect and builds; owner reviews, chooses options, sets credentials.** | Owner's instruction |
| 2026-11-29 | **Skip field interviews.** Desk research replaces Phase 0; proof comes from a 5–10 garage pilot (MVP Step 7). | Owner's instruction; pilot usage is stronger proof than interviews |
| 2026-11-29 | Build step by step; each step reviewed before the next. | Owner's instruction |
| 2026-11-29 | Rules: scale-ready, strong security, never break the app, no repeated crawling, concise replies. | Owner's instruction (in CLAUDE.md) |
| 2026-11-29 | Android app for garages + SMS link for vehicle owners; web dashboard later. | Small garages have phones, not computers |
| 2026-11-28 | Stack: Expo + Next.js + Supabase, TypeScript; generic asset-service core. | Claude Code builds it well; room for other verticals |
| 2026-11-28 | No "Tax Invoice" wording until IRD billing-software approval. | Legal safety |
