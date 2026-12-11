# CLAUDE.md: rules for Claude Code in this project

## What this project is
**MeroGarage** (मेरो ग्यारेज): software for Nepal's vehicle workshops (garages). Vehicles only. Non-vehicle repair belongs to the sister project **SajiloKaam**, which MeroGarage will connect to through an API. Keep the core generic and the API boundary clean. Phase 1 covers job cards, customers/vehicles, receipts, and **service reminders by SMS** in the garage's name. The long-term goal is a vehicle-care network: an owner app, parts ordering, vehicle-history and battery reports, and fleets. After that, the same engine serves other repair businesses.
Read **PLAN.md** (business), **BUILD-PLAN.md** (tech) and **VALIDATION.md** (field test) before big changes.

Current phase: **Platform build: foundations first, then stakeholder modules** (see `docs/blueprint/platform-blueprint.md`, approved 30 Nov 2026; research in `docs/research/`). MVP Steps 1–6 are done; go-live/pilot work (Step 7 Parts C–F) waits until the owner asks. MeroGarage is a **bridge**: connect and record, never sell, hold stock or handle other businesses' money. Claude = PM/architect/builder; the owner reviews, picks options and sets credentials. Build one step, get it reviewed, then the next.

## Stack
TypeScript everywhere. Expo (React Native, Android first) in `apps/mobile`, the customer link page as a Cloudflare Worker in `apps/link`, and Supabase (Postgres, Auth, Storage, Edge Functions) in `supabase/`. Shared pure logic lives in `packages/core`, validated with zod.

## Domain glossary
- **Garage / organization:** a tenant. Every org-scoped row has `org_id`.
- **Job / job card:** one visit of one vehicle. Status: Received → Working → Waiting parts → Ready → Delivered.
- **Asset:** the thing being serviced. In Phase 1 that's always a vehicle (`asset_type = 'vehicle'`, fields in `attributes`).
- **Global vehicle:** cross-garage identity by normalized plate. **No personal data.**
- **Bluebook:** the vehicle registration book, renewed yearly (a renewal reminder).
- **BS / Bikram Sambat:** Nepali calendar. Store UTC; display BS.
- **SoH:** battery state of health (%), for EVs.

## Non-negotiable rules
1. **Row-level security on every org-scoped table**, with SQL tests proving garage A cannot see garage B. No exceptions.
2. **Never put secrets in code, chats, logs or commits.** The owner sets keys in the dashboards. The service-role key is used only in edge functions/server code.
3. **Money = integer paisa. Time = UTC.** Display NPR and BS dates in the UI.
4. **Every user-facing string goes through i18n** (`en` + `ne`). PDFs use Noto Sans Devanagari.
5. **Documents say "Estimate" or "Receipt / Job Card". Never "Tax Invoice"** until IRD billing-software approval is recorded in this file.
6. **Cross-garage vehicle history is shown only with an active owner `history_share` consent.**
7. **Reminders:** only with customer consent, sent in the garage's name, never at night (21:00–07:00 Nepal time), opt-out always honoured, cost logged.
8. **No lending, insurance selling or holding money** in the product. Partners do that.
9. **Google Play app is consumption-only:** no purchase buttons or payment links in the app. Billing lives on the website.
10. **Keep the core generic:** no vehicle-specific columns in core tables. Use `assets.attributes` plus type schemas so other verticals fit later.
11. **Never use real customer data in development.** Seed/fake data only.

## Built for scale (thousands of garages, millions of vehicles)
- Multi-tenant from day one (`org_id` + RLS). Index every foreign key and every common filter (`org_id`, plate, phone, `due_on`).
- Pagination on every list. No unbounded queries. Heavy work (SMS, PDFs, reports) runs in background jobs, never in the request.
- Stateless servers, config via env, everything as code (migrations, policies, functions) in the repo.

## Strong security (non-negotiable)
- RLS on every table, plus SQL tests for cross-garage access. The service-role key is used only server-side.
- Validate all input server-side (zod). Never trust the app.
- OTP login with rate limits and lockout. Short sessions, refresh tokens, sign out everywhere.
- Every admin or support action goes in `audit_log`.
- No personal data in logs, analytics or error reports (mask phones).
- Photos and PDFs only through short-lived signed URLs. Public share tokens are long, random, revocable and expiring.
- 2FA on GitHub, Supabase, Cloudflare, Expo and the SMS provider. Secrets only in dashboards/env. Run a secret scan in CI.
- Dependency updates and audit in CI. `/security-review` plus a human review before every release.
- Daily backups and a monthly restore drill.

## No-breaking rule (the app must never break for garages)
- Nothing merges unless typecheck, lint, tests and the migration check pass.
- Database changes are backward-compatible only: expand → migrate data → contract later. No destructive migration without a fresh backup and an explicit OK.
- New features ship behind feature flags. Release path: staging → 3 pilot garages → everyone. Every release has a rollback plan.
- Old mobile app versions must keep working (versioned API + minimum-version check; force-update only when unavoidable).
- Don't change shared `packages/core` logic without tests covering the old behaviour.

## No repeated crawling (save time and tokens)
- Read only the files needed for the current task. Don't re-scan the whole repo or redo research each session.
- Check CLAUDE.md, `docs/specs/` and `docs/decisions.md` first. Re-crawl only when something changed or information is missing.
- Record each important decision once in `docs/decisions.md` (date, decision, why).
- Keep replies to the owner short and to the point.

## How to work
- A spec comes before code: `docs/specs/<feature>.md` (users, steps, edge cases, done-when).
- Write tests first for `packages/core` logic: plate normalizer, BS dates, money, reminder scheduling, permissions.
- One feature per branch. Keep changes small and reviewable.
- Run typecheck, lint and tests before saying something is done. Report failures honestly.
- Before a release: `/code-review` and `/security-review`.
- Design for cheap Android phones and bad internet: small bundles, compressed photos (about 300 KB), offline job cards.
- Ask the owner before adding new paid services, changing the data model's privacy rules, or anything touching money flows.

## Commands
- install: `npm install` (root; npm workspaces)
- dev (mobile): `cd apps/mobile` then `npx expo start` (Expo Go; `--tunnel` if the phone can't connect)
- look check (dev only): in `apps/mobile` run `npx expo start --web --port 8082`, open `/dev` at phone size (360×740) and take screenshots before giving the owner test steps
- all checks: `npm run check` (typecheck + lint + unit tests); bundle check: `npx expo export --platform android` in `apps/mobile`
- plate normalizer: edit `packages/core/test/fixtures/plates.json` first, then `node scripts/gen-plate-sql-test.mjs` (regenerates the SQL test; CI fails if it's stale). TS (`packages/core/src/plate.ts`) and SQL (`private.plate_key`) must stay identical.
- link page (Cloudflare Worker): `npm run dev --workspace @garage/link` (local, port 8787); tests `npm test --workspace @garage/link`; local values in `apps/link/.dev.vars` (see `.dev.vars.example`; SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY, public values, never committed); live values are Wrangler secrets; deploy `npm run deploy --workspace @garage/link`.
- db tests: CI runs `supabase test db`. Without Docker, convert a test with `node scripts/hosted-test.mjs <file>` and run it on the **dev** project (it rolls back and leaves nothing).
- db migrate: add a file in `supabase/migrations/`, apply it to dev with the same name; never edit an applied migration (add a new one).
