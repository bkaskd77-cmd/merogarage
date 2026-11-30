# Step 7 spec: Release readiness, then pilot and Google Play

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Parts A and B merged; Parts C–F waiting** (owner: platform foundations first, 30 Nov 2026) · 30 Nov 2026
Goal (from `mvp.md` §4, `VALIDATION.md`): real garages use MeroGarage every week, and we measure whether it helps.
**Owner decision (30 Nov):** finish the full development first, then release on **Google Play for everybody**. The pilot starts when real login codes work (business + SMS provider decided later).

## 1. Success after 8 weeks of pilot
- ≥60% of pilot garages use it weekly; ≥15 jobs per garage per week.
- ≥10% of reminded customers come back (the app already counts this).
- ≥5 garages agree to pay (founding-garage price, `VALIDATION.md` §5). **No money is taken** until a registered business with PAN can issue proper receipts (never "Tax Invoice").

## 2. Decisions (30 Nov 2026)
| Topic | Decision |
|---|---|
| Business that holds the accounts | Decide later |
| Login codes | **Wait for an SMS provider** (needs the business). WhatsApp stays for reminders only (already free from the garage's phone). |
| Live database | **Supabase free plan** for the pilot. Its limits: paused after a week of low use (daily garage use keeps it awake) and **no backups** → we add our own encrypted daily backup + a restore drill. Upgrade to Pro (about $25/month) when garages pay or data grows. |
| Customer link page | **Cloudflare Workers, free plan** (business use allowed), free `*.workers.dev` address; a real domain later. |
| App release | **Google Play, public**, after full development. $25 one-time account; a new personal account first needs a **closed test with 12 testers for 14 days** (pilot garages + helper can be the testers). |
| Visits and check-ins | **A field helper** does setup visits and week-1/week-2 check-ins with a checklist; the owner sees the weekly report. |

## 3. Build parts (each reviewed, then merged), in this order
- **A: Security review + hardening.** `/security-review` and a code review of the whole app, fixes, dependency audit, no personal data in logs/errors, rate limits checked. No accounts needed.
- **B: Link page on Cloudflare.** Move the small estimate/receipt page to a Cloudflare Worker (same plain HTML, same strict security headers, tests kept). Owner creates a free Cloudflare account.
- **C: Live environment.** Live Supabase project (free, Mumbai; owner creates it and sets keys), all migrations applied, RLS tests run against it (fake data, then removed), test numbers off; **own encrypted daily backup** + restore drill; release build profile with the final app id (permanent on Google Play) and name "MeroGarage".
- **D: Legal, help and pilot report.** Privacy policy + terms (Nepali + English, Individual Privacy Act 2075, Electronic Transactions Act 2063; drafts now, published when the business is decided), links in the app, "Help" button (WhatsApp to support), pilot report for us with **counts only, no personal data** (per garage: active days, jobs, reminders sent/came back, offline changes).
- **E: Real login codes** *(waits for business + SMS provider)*: Supabase Send-SMS hook → our edge function → provider (Sparrow SMS or Aakash SMS; never Twilio), Nepali numbers only, rate limits, no codes in logs.
- **F: Google Play.** Store listing (Nepali + English), screenshots, data-safety answers, consumption-only check; closed test (12 testers × 14 days) = the pilot; then public.

## 4. Rules
- Real customer data only in the live project; the dev project keeps fake data. No personal data in logs, reports, backups in plain form, or error reports.
- Garages own their data; we never use it for anything else. Reminders stay consent-only, in the garage's name, never at night.
- Every change goes through the same tests, review and merge; old app versions keep working.

## 5. Not in Step 7
Automatic paid SMS reminders (after the provider) · web dashboard · subscriptions/billing · IRD billing approval · iOS.

## 6. Done when
- [ ] Security review done and fixed (Part A).
- [x] Link page live on Cloudflare at https://merogarage-link.merogarage.workers.dev (tested live: view, approve, please call, bad link → 404, security headers); Vercel never used, Next.js app removed (Part B).
- [ ] Live project ready, encrypted daily backup running, restore drill passed (Part C).
- [ ] Privacy policy, terms, help and pilot report ready (Part D).
- [ ] Real login codes work on a Nepali number (Part E).
- [ ] Closed test running with ≥12 testers; then public on Google Play (Part F).
