# Build Plan: how to build it with Claude Code

Start building only after Phase 0 passes (VALIDATION.md). This file covers the tech choices, the architecture that leaves room for a much bigger business, the data model, the Phase 1 sprints, and how to work with Claude Code safely.

---

## 1. Principles

1. **Boring, popular tech that Claude Code knows very well.** One language end to end: TypeScript.
2. **Generic core, vehicle as the first "template".** The engine is *Customer + Asset + Job + Parts + Document + Reminder + History*. Vehicles are the first asset type. Phones, appliances, generators and solar systems can be added later without a rewrite.
3. **Android first, offline-friendly.** Garages use cheap Android phones with patchy internet. Job cards must work offline and sync later.
4. **Nepal-first details from day one:** Nepali and English, Bikram Sambat dates, NPR in paisa, Nepali plate numbers, SMS and Viber.
5. **Security from day one.** Many garages share one database, so every row is locked to its garage (row-level security). Personal data stays minimal.
6. **Ship every week to 3–5 pilot garages.** Talk to them every week. The backlog comes from them, not from guesses.

---

## 2. Recommended stack

| Layer | Choice | Why |
|---|---|---|
| Mobile app | **Expo (React Native) + TypeScript**, Android first | One codebase; Claude Code is strong at it; OTA updates; can do iOS later |
| Offline storage | expo-sqlite + a small sync queue | Job cards and customers work without internet |
| Web | **Next.js** (App Router) | Garage dashboard, public job/history pages, marketing site, internal admin |
| Backend | **Supabase**: Postgres, Auth, Storage, Edge Functions, cron | Managed, cheap at the start, standard Postgres, so we can move later (e.g., a Nepal data centre if a bank/insurer partner requires it) |
| Shared logic | `packages/core`: zod schemas, plate normalizer, BS dates, money, reminder rules | Same rules on phone, web and server |
| SMS | **Open decision** (bulk SMS or not; provider chosen before Step 5). Candidates: Sparrow SMS, Aakash SMS. Not Twilio (cost). Always behind our own `messaging` interface | Cost and reach decide; swap providers easily; Viber/WhatsApp possible |
| Our subscription billing | Web checkout (Khalti / eSewa / Fonepay merchant) + bank transfer at first | Google Play merchant accounts aren't available to Nepali companies, so the app stays **consumption-only** (no buy buttons or payment links in the app) |
| PDFs | Server-side rendering with **Noto Sans Devanagari** | Correct Nepali text in receipts and reports |
| Dates | Store UTC; display **Bikram Sambat** via a tested converter library | Garages think in BS months |
| Monitoring | Sentry (errors), PostHog (product analytics) | Know what breaks and what's used |
| CI | GitHub Actions: typecheck, lint, tests, migration check | Catch Claude's mistakes automatically |
| Hosting region | Supabase in Mumbai or Singapore (test latency from Nepal) | Closest regions |

Paying for cloud tools from Nepal needs a bank-issued dollar card. NRB annual limits apply, so check yours. Claude Code can manage Supabase and Vercel through the connectors in this setup, and you approve each change. **You set API keys and secrets yourself in the dashboards; never paste them into chats or code.**

---

## 3. Architecture (built so the business can grow)

```
nepal-garage-platform/
├─ apps/
│  ├─ mobile/        Expo app: garage staff (Phase 1), owner app later (Phase 2)
│  └─ web/           Next.js: garage dashboard, public job & history pages, admin, marketing
├─ packages/
│  ├─ core/          zod schemas, plate normalizer, BS dates, money, reminder engine (pure, tested)
│  ├─ ui/            shared components, Nepali/English strings
│  └─ api-client/    typed Supabase queries used by both apps
├─ supabase/
│  ├─ migrations/    SQL schema + row-level security policies (versioned)
│  ├─ functions/     edge functions: send-sms, reminders-cron, pdf, billing-webhooks
│  └─ seed/          fake demo data only (never real customers)
├─ docs/
│  └─ specs/         one short spec per feature before coding
├─ PLAN.md  VALIDATION.md  BUILD-PLAN.md  CLAUDE.md
```

**Module map** (each module owns its tables, functions and screens):

| Module | Phase | Notes |
|---|---|---|
| identity & orgs | 1 | Organizations (garage, later fleet, dealer, distributor, bank, insurer), members, roles |
| customers | 1 | Belong to an organization; consent for reminders |
| assets | 1 | Generic table + `asset_type` + validated attributes; vehicle is the first type |
| jobs | 1 | Work orders with status pipeline, lines, photos |
| documents | 1 | Estimates and receipts (not "tax invoice" until IRD approval) |
| reminders & messaging | 1 | Rules engine + SMS provider adapter + delivery logs + costs |
| reports | 1 | Daily/weekly income, jobs, returning customers |
| stock | 2 | Parts list, stock in/out, low-stock alerts |
| billing (our SaaS) | 1–2 | Plans, trials, web payments |
| owner app ("vehicle wallet") | 2 | Owner sees history across garages *only with consent*; renewals; booking |
| EV & battery | 2 | Battery-health readings per job; later certificates |
| brand programmes | 2 | Lubricant/parts loyalty: scan codes, points, sell-through data |
| marketplace | 3 | Garages order parts from distributors |
| reports-as-product | 3 | Vehicle history and battery reports with QR verification |
| fleet | 3 | Multi-vehicle owners, costs, renewals, uptime |
| partner APIs | 3–4 | Banks and insurers, consent-based |
| vertical templates | 5 | Phone repair, appliance repair, solar/inverter… reuse the same engine |

**Expansion rule:** nothing vehicle-specific goes into the core tables. Vehicle fields live in `assets.attributes` (validated by the vehicle schema), with a separate `global_vehicles` identity table for cross-garage history.

---

## 4. Data model (first version)

All money is in **paisa (integer)**, timestamps are in **UTC**, and every org-scoped table has `org_id` plus row-level security.

| Table | Key columns |
|---|---|
| `organizations` | id, name, type (`garage`/`fleet`/`dealer`/`distributor`/`partner`), pan, vat_registered, province, district, municipality, ward, address, plan, created_at |
| `locations` | id, org_id, name, address, phone |
| `members` | id, org_id, user_id, role (`owner`/`manager`/`mechanic`/`cashier`), active |
| `customers` | id, org_id, name, phone, alt_phone, notes, reminder_consent, consent_at, consent_source |
| `assets` | id, org_id, customer_id, asset_type (`vehicle`…), attributes jsonb, global_vehicle_id (nullable), last_odometer |
| `global_vehicles` | id, plate_normalized (unique), plate_raw, chassis_no (optional), make, model, fuel_type. **No personal data.** |
| `jobs` | id, org_id, location_id, asset_id, customer_id, status, odometer_in, complaint, diagnosis, assigned_to, promised_at, delivered_at, total_paisa, public_token, created_by |
| `job_lines` | id, job_id, kind (`labour`/`part`/`other`), description, qty, unit_price_paisa, stock_item_id |
| `job_photos` | id, job_id, storage_path, taken_at |
| `documents` | id, org_id, job_id, type (`estimate`/`receipt`), number, pdf_path, issued_at |
| `payments_received` | id, org_id, job_id, method (`cash`/`qr`/`bank`/`credit`), amount_paisa, received_at |
| `reminder_rules` | id, org_id (null = default template), asset_type, kind (`service`/`bluebook`/`insurance`/`custom`), trigger (`days`/`km`), value, template_ne, template_en |
| `reminders` | id, org_id, asset_id, customer_id, kind, due_on, status (`scheduled`/`sent`/`failed`/`cancelled`), sent_at, channel, message_id |
| `messages` | id, org_id, to_phone, channel (`sms`/`viber`), body, provider, provider_ref, status, cost_paisa, created_at |
| `battery_readings` | id, asset_id, job_id, soh_percent, method, tool, notes, read_at |
| `consents` | id, customer_id, scope (`reminders`/`history_share`), granted, at, source, revoked_at |
| `audit_log` | id, org_id, actor_id, action, entity, entity_id, at, diff jsonb |
| `subscriptions` | id, org_id, plan, status, trial_ends_at, period_end, payment_ref |

**Row-level security:**
- A member can read and write only rows of organizations they belong to.
- `global_vehicles` is readable for lookup and contains no personal data.
- Cross-garage history is served only through a function that checks an active `history_share` consent.

---

## 5. Nepal-specific details to get right (tell Claude explicitly)

- **Plate numbers:** both the old zonal style (e.g., `बा २ प १२३४` / `Ba 2 Pa 1234`) and the newer province/embossed formats exist. Store the raw text and a normalized key; write the normalizer with many test cases; always allow manual correction. Camera reading (OCR) comes later.
- **Bikram Sambat:** reports and reminders show BS dates and months. Test the converter against the official calendar for the years you use.
- **Language:** every string goes through i18n (`en`, `ne`) from day one. Nepali digits are optional.
- **Phones:** Nepali mobile numbers (validate format) and SMS OTP login through a Supabase SMS hook that calls your SMS provider.
- **SMS rules:** transactional reminders only, sent in the garage's name, no messages at night, opt-out honoured, cost logged per garage.
- **Documents:** label them **"Estimate"** and **"Receipt / Job Card"**. Do **not** print "Tax Invoice" until we get IRD billing-software approval. Taxpayers must use IRD-certified billing software; garages keep issuing VAT bills from their own approved system for now.
- **Low-end phones:** small app size, compress photos (about 300 KB), virtualized lists, works on Android 9+.
- **Offline:** create and edit customers and jobs offline; queue changes; sync with "last write wins per field" plus audit log. Keep offline scope small in Phase 1.

---

## 6. Phase 1 MVP: scope and sprints (about 8–10 weeks)

**In scope:** login, garage setup, staff roles, customers and vehicles, job cards with photos, estimate/receipt PDF, share link for the owner, reminder engine with SMS, simple daily/weekly report, subscription plans with web payment, basic admin.
**Out of scope for now:** stock management, multi-branch, owner app, marketplace, tax invoices, iOS, Viber/WhatsApp, OCR, AI features.

| Week | Deliverable | Done when… |
|---|---|---|
| 0 | Repo, CI, Supabase dev + staging, Expo + Next.js skeleton, i18n, Sentry | CI green; app opens on a cheap Android phone; Nepali/English toggle works |
| 1 | Phone OTP login, create garage, invite staff with roles | A mechanic sees only their garage; row-level security tests pass |
| 2 | Customers + vehicles (plate normalizer, search by plate/phone/name) | 200 seeded vehicles searchable in under 1 s; normalizer has 50+ passing test cases |
| 3 | Job cards: create, status pipeline (Received → Working → Waiting parts → Ready → Delivered), labour/part lines, photos, assign mechanic | A full job can be done in under 60 seconds of typing; photos upload compressed |
| 4 | Estimate/receipt PDF (Nepali/English, BS date, garage logo), share link page for the owner | Owner opens the link on any phone and sees status + receipt; no login needed; token unguessable |
| 5 | Reminder engine: default rules per vehicle type (e.g., bike every N days/km), bluebook & insurance dates, consent, scheduled SMS via provider, delivery logs, cost per garage | Reminders fire on time in staging; opt-out stops them; a garage sees "sent / delivered / came back" |
| 6 | Reports: today's income, jobs this week, returning customers, reminder results | Owner sees numbers matching the job list |
| 7 | Offline mode for customers and jobs; performance pass on low-end Android | Airplane-mode test passes: create a job offline, sync later without loss |
| 8 | Plans and trials, web payment page, admin panel (support view with audit), onboarding (import contacts or past customers) | A pilot garage can sign up, try it, and pay without our help |
| 9–10 | Hardening: `/security-review`, row-level security test suite, backup + restore drill, privacy policy and terms, Play Store listing (consumption-only), pilot rollout to Phase 0 garages | Checklist in §9 complete |

**Phase 1 success:** 50 garages using it weekly in one area, reminders measurably bring customers back, and at least 20 paying garages.

---

## 7. How to work with Claude Code (the weekly loop)

1. **Monday: talk to garages.** Visit 3–5 pilot garages. Write what you saw in `docs/field-notes/<date>.md`.
2. **Write a short spec** for each feature in `docs/specs/<feature>.md`: who uses it, steps, edge cases, done-when.
3. **One feature per Claude Code session/branch.** Start bigger features in plan mode so you approve the plan first.
4. **Tests first for core logic:** plate normalizer, BS dates, money math, reminder scheduling, permissions.
5. **Review every diff.** Run `/code-review` on each change and `/security-review` before every release.
6. **Release path:** staging → 3 pilot garages → everyone. Keep a changelog in Nepali for garages.
7. **Never use real customer data in development.** Use seed data only.
8. **Keep CLAUDE.md current.** When you correct Claude twice about the same thing, add a rule there.

**Example first prompts:**
- *"Read CLAUDE.md and BUILD-PLAN.md. Set up the monorepo from §3 with Expo, Next.js, Supabase and CI. Stop after the skeleton builds and tell me what to configure myself."*
- *"Write `packages/core/plate` to normalize Nepali plate numbers (old zonal and new province formats). Start with failing tests covering 50 real-looking examples, then implement."*
- *"Create the Phase 1 schema from BUILD-PLAN.md §4 as a Supabase migration with row-level security on every org table, plus SQL tests proving a member of garage A cannot read garage B."*

**Hire a human reviewer early.** Get a trusted senior developer, part-time, to review security, row-level security and backups before the first paid garage, then monthly.

---

## 8. Later phases: technical roadmap (design now, build later)

| Phase | Build |
|---|---|
| 2 | Stock (parts in/out, low-stock alerts); staff and commissions; multi-branch; **EV battery log**; **owner app / vehicle wallet** (history with consent, renewals, nearby garages, booking); Viber Business Messages channel; **brand programmes** (scan codes on oil/parts → points; sell-through dashboards for brands); data export for garages |
| 3 | **Parts ordering marketplace** (distributor catalogues, orders, delivery status, credit terms by distributor); **vehicle-history and battery-health reports** (PDF + QR verification page); bank/insurer pilot APIs (consent-based); **fleet module** (per-vehicle costs, renewals, downtime); apply for **IRD billing-software approval** and add tax invoices |
| 4 | Used-vehicle **valuation index** (from listings + service history); insurer repair-network workflow (estimates, photos, approvals); finance referrals (bank does the lending); data warehouse and analytics; OCR for plates and documents; AI helpers (e.g., diagnosis notes, Nepali voice-to-job-card) |
| 5 | New **vertical templates** on the same core: mobile/electronics repair, appliance/AC repair, generator/inverter/solar service (battery health again), lift maintenance, home services; multi-country settings |

---

## 9. Quality bar before the first paid garage

- [ ] Row-level security tests pass for every table; tests prove cross-garage access is impossible.
- [ ] Daily automated backups **and** one successful restore drill.
- [ ] Sentry on mobile, web and edge functions; alerts reach your phone.
- [ ] Privacy policy and terms (Nepali + English) live; consent recorded for reminders.
- [ ] Garage can export all its data (CSV) and delete its account.
- [ ] Support channel (Viber/phone) with a response promise.
- [ ] No secrets in the repo (scan); production keys only in the hosting dashboards.
- [ ] `/security-review` done; human reviewer sign-off.

## 10. Tech running costs (rough, Phase 1)
- Supabase Pro about $25/month; Vercel Pro about $20/month (or free tier at first); Sentry/PostHog free tiers; Google Play developer account $25 one-time; domain about $15/year.
- SMS: pay as you go. One local provider's festive offer was about Rs 0.75–0.95 per SMS before VAT, but standard rates vary by volume and network, so get a quote.
- Apple developer ($99/year) only when you add iOS.
