# Foundations spec (F1–F6)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Approved 30 Nov 2026; Parts 1–4 merged — foundations done (6 Dec 2026)** · 30 Nov 2026
From: `docs/blueprint/platform-blueprint.md` §7 (approved). These six foundations come before any new stakeholder module. They change the inside of the system more than the screens; garages keep working exactly as today (no-break rule).

## Build in 4 reviewed parts
| Part | Foundations | Why this order |
|---|---|---|
| **1** | **F1** Business types, roles, verification, business switcher | Every permission and screen depends on it |
| **2** | **F6** Structured capture on every job + **F4** chassis number | Data starts piling up from real use as early as possible |
| **3** | **F5** Locked documents with QR check | Bills, quotes and certificates all need it |
| **4** | **F2** Owner accounts + vehicle claim, **F3** consent ledger | The owner side opens cross-business sharing; needs F1, F4, F5 |

Each part: migration (expand only) + RLS + SQL tests (incl. "garage B can't see A") + core rules with unit tests + screens + i18n + phone check.

---

## Part 1 — F1: business types, roles, verification, switcher
**Today:** a business (`organizations`) has one `type` (always "garage"); staff roles are owner / manager / mechanic / cashier; the app always opens the first garage.

**After:**
- **Business types** per business, switched on separately: `garage` (default), `dealer_service` (authorised service centre), `used_dealer`, `parts_seller`, `fleet`. Each has a status: requested → verified (or rejected / suspended). The old `type` column stays for older app versions.
- **Tabs follow types.** A garage-only business sees only garage tabs; switching on "parts seller" adds its tab later (Step 4). Data is never copied between types.
- **Roles** stay per business; new roles only when a module needs them (e.g. parts desk in Step 4, fleet approver in Step 3). Permissions are checked in the database, the app only hides buttons.
- **Verification** of a business (to be visible to *other* businesses): what was checked (PAN, shop photo, brand authorisation for dealer service), by whom, when; audited. Until verified, a business works normally for itself but is invisible to others.
- **Business switcher:** a person in several businesses picks one; screens, saved copy and offline queue stay separate per business.
- **Admin:** MeroGarage staff verify businesses through secured database functions (service side only), logged in the audit trail; an admin screen comes later.

Done when: types/status tables with RLS + tests; old app versions still work; switcher on the phone; a garage can request another type (e.g. parts seller) and see "waiting for verification"; verification only by our staff, audited.

**Built (30 Nov 2026, branch `f1-business-types`):** migration 018 (`business_types`, verification status on the business, `business_checks`, `business_details` with PAN/VAT, owner-only), 28 database tests; `packages/core/src/business.ts` with tests; Settings shows types, verification status, PAN/VAT (owner edits, manager reads) and "Ask MeroGarage to verify"; business switcher when a person is in several businesses (saved copies and offline queue are already per business). Parts seller / used dealer / fleet switch on at once; dealer service waits for our check. **Not in the app yet:** the "add a type" button — the database function is ready, but each type's button comes with its module (Step 3/4), so nobody switches on a type that has no screens yet. Our team runs `private.admin_record_check` / `private.admin_decide_type` in the Supabase SQL editor (logged).

## Part 2 — F6 + F4: structured capture and vehicle identity
- **Odometer** at job intake (already a field) shown more prominently; at delivery the next-service suggestion can use it later.
- **Battery health (EVs and hybrids):** asked on EV jobs, may be skipped (owner decision); readings with percent (SoH), method (vehicle display / BMS app / tester), device name, who read it, when; attached to the job and the vehicle; history per vehicle.
- **Part source on each part line:** genuine from dealer · local seller (with seller name, later a linked seller business) · customer brought it · used/reconditioned · unknown; optional brand and part number.
- **Photos:** before/after/damage kinds already exist; prompt for before/after on delivery (optional).
- **F4 chassis number:** optional on the vehicle (validated format), stored as a normalised key on the cross-garage vehicle record (no personal data), so the vehicle stays the same when its plate changes (embossed plates, transfers). Plate rules (Devanagari + English) unchanged.

Done when: fields in app + database + tests; old jobs unaffected; reports/exports include them; nothing shared across garages yet.

**Built (30 Nov 2026, branch `f2-capture`):** migrations 019–021; 46 database tests (and the jobs, offline, vehicles and reminder-date tests re-run: all pass); core `capture.ts` with tests.
- **Chassis:** optional on the vehicle (Edit vehicle), stored in one form (`ME4JC4512AB`). The cross-garage vehicle record now matches by chassis first, else plate, so a plate change keeps the same vehicle. Still no personal data there and apps still can't read it. "Hybrid" added as a fuel.
- **Part source:** on part lines (genuine from dealer · local shop · customer brought it · used · not known), seller name where it fits, brand and part number behind "+ Brand, part number". Works offline too. Not shown on the customer's link page.
- **Battery health:** optional field on the New job form for EV/hybrid vehicles, next to the kilometres (owner, 1 Dec 2026), sent with the job so it also works offline (migration 021); plus a card on the job (percent, how it was read, tester name) and history on the vehicle page; owner/manager can remove a wrong reading (logged), nobody edits. The job card adds readings online only, like photos.
- **Keyboard:** every screen now moves up when the keyboard opens, so the field being typed in stays visible (owner found it on the phone).
- **Delivery question:** when a job is delivered without an after photo (or, on EVs, without a battery reading), the app asks once: "Add it first" or "Deliver now". It never blocks.
- **Odometer:** shown as a row on the job and in the vehicle's job history.
- **Not yet:** there are no reports/exports in the app yet; they will include these fields when they come.

## Part 3 — F5: locked documents with QR check
- **Documents table** for estimates, receipts (today's receipt numbers move in, numbers unchanged), later quotes, bills and certificates: kind, series, number per business per Nepali fiscal year (from Shrawan 1), issued by/at, a frozen copy of what was issued, status issued/cancelled with reason; **never edited or deleted**.
- **QR check page** on our Cloudflare page: scanning shows "genuine document from <garage>, issued <BS date>, status" — minimal details, no customer data.
- Built to IRD's billing rules (sequence without gaps, no delete, cancellation records, audit log) so we can apply for IRD certification later. Wording stays "Estimate" / "Receipt" (never "Tax Invoice").
- PDF of estimate/receipt (Noto Sans Devanagari) to share or print.

Done when: documents + QR page + PDF; receipts on the link page unchanged for customers; tests for numbering, no-edit, cancel; tax-adviser question noted.

**Owner decisions (6 Dec 2026):** the QR check page shows garage, type, number, BS date, status **and the total** (never customer data); an estimate gets its number when it is **shared or printed** (unchanged → same number); a reopened job delivered again **unchanged keeps its receipt**, **changed → the old receipt is kept as cancelled ("replaced") and the next number is issued** (the IRD way).

**Part 3A built (6 Dec 2026, branch `f3-documents`), database only:** migration 022; 44 database tests (jobs, receipts and payments tests re-run: all pass); core `documents.ts` with tests (fiscal year, labels; a test checks the database's fiscal-year table equals the app calendar).
- `documents` (estimate/receipt): number per business, kind and fiscal year from 1 Shrawan, no gaps (counter in the same transaction); frozen copy (garage with PAN if saved, customer, vehicle, job, lines, totals; no payments); never edited or deleted, not even by our team (guard trigger); cancel only with a reason, who and when kept; audited.
- Receipts: issued by the database at delivery; a cancelled job cancels its receipt; a receipt is never cancelled by hand (it follows its job). Today's receipt moved in unchanged (R-1, 2083/84). `jobs.receipt_no` stays for older apps; `jobs.receipt_doc_id` links the document. Receipt numbers restart each fiscal year.
- `issue_estimate(job)` (any staff, open job with lines), `cancel_document(doc, reason)` (owner/manager, estimates), `check_document(code)` for the QR page (anyone with the 43-character code: garage, type, number, date, status, total, replaced).
- **Part 3B built (6 Dec 2026, branch `f3b-qr-pdf`):** QR check page `/d/<code>` on the Cloudflare link page (genuine / cancelled / newer estimate exists; garage, type, number, BS date, total; Nepali first; read only; 6 tests). App: "Estimates and receipts" card on the job (estimate PDF issues/locks the estimate; receipt PDF after delivery; list with numbers and status; owner/manager cancels a wrong estimate with a reason); sharing the estimate link also locks the estimate. PDF made on the phone (A4, Noto Sans Devanagari, QR code to the check page; works offline once the document is saved). New packages: expo-print, expo-sharing (both in Expo Go), qrcode-generator (MIT, no dependencies).
- **Tax adviser question (open):** before IRD approval, confirm with a tax adviser what a non-VAT garage's receipt must show and whether IRD needs our software certified before garages may use it for their books.

## Part 4 — F2 + F3: vehicle owners and consent
- **Owner account:** a person signs in with their own phone (same login). Separate from any garage's customer record; the garage's customers stay the garage's.
- **Claim a vehicle:** from a job link or receipt ("Save to my MeroGarage"); auto-verified when the owner's phone matches that garage's customer phone, otherwise the garage confirms.
- **What the owner sees** (owner decision): their own vehicles, the jobs where *they* were the customer **at any garage on MeroGarage**, renewal dates; never a previous owner's jobs without that owner's consent.
- **Consent ledger:** each consent records who gave it, to whom (a business or a purpose), what data, why, until when; withdraw anytime; **every share is logged**. Today's reminder consents move in unchanged.
- **Uses later:** a new garage sees the vehicle's history (Step 2), certificates go to a bank or buyer (Step 5).

Done when: owner sign-in and claim; consent ledger with expiry/withdraw/log; tests that nothing crosses businesses without a consent; Privacy Act duties listed for the lawyer check.

**Owner decisions (6 Dec 2026):** an owner adds a vehicle by **phone + typing the plate** (guards recycled numbers); a history share is given **only by the owner, in the app**; it **ends by itself after 90 days** (renew or withdraw any time).

**Part 4A built (6 Dec 2026, branch `f4-owners-consents`), database only:** migration 023; 42 database tests; core `consent.ts` with tests (a test checks purposes, default days and the claim limit match the database).
- `claim_vehicle(plate)` → claimed / already / no_match / too_many (10 wrong tries a day); `my_vehicles()`, `my_vehicle_jobs(vehicle)`: only jobs where the owner was the customer (their verified phone), at any garage; never a previous owner's; `remove_my_vehicle` also ends its shares.
- Consent ledger `owner_consents` (who, about which vehicle, to which garage, what data, why, until when, withdrawn) + `consent_uses` (every read logged); `grant_history_share` (owner only; only to a garage that has the vehicle under the owner's phone; 1–365 days, 90 default), `withdraw_consent`, `my_consents()` (also shows garage-recorded reminder consents, which the owner can stop with `withdraw_reminder_consent`).
- First use: `vehicle_history(garage, vehicle)` shows other garages' jobs of each owner who shares with this garage now; what was done, km, parts and source, battery health; **no prices**; logged per use. Without an active consent: nothing.
- Privacy Act questions for the lawyer: `docs/legal/privacy-checklist.md`.
- **Part 4B built (6 Dec 2026, branch `f4b-owner-screens`):** migrations 024–025 (`my_vehicle_garages`, `history_access` check without logging, `stop_history_share`), 49 database tests. App: owner side "My vehicles" (add by plate with clear answers; renewal dates; my service history at every garage with receipt numbers and dues; share with a garage for 90 days with a purpose, stop any time; remove a vehicle); "What I agreed to" (history shares with how often each was looked at, garages' reminders; stop any). Entry: a person without a business picks "I only own a vehicle" on the first screen (remembered on the phone, cleared at sign-out); business users open it from Settings → "My own vehicles". Garage vehicle page: "History shared by the owner" appears only while a share is open; the history loads only on "Show history" (each look is logged and the owner sees it).

## Not in the foundations
Owner app screens beyond claim/records/consents (Step 2) · parts network (Step 4) · certificates (Step 5) · web dashboard · partner API · go-live work.

## Owner decisions (30 Nov 2026)
1. **Verification:** our team checks by hand at first (PAN, shop photo, dealer papers), logged; admin screen later.
2. **Owner view:** owners automatically see **their own jobs at any garage** (where their phone was the customer); never a previous owner's jobs without that owner's consent.
3. **Order:** the 4 parts as above.
4. **Battery health:** asked on EV jobs, the mechanic may skip.
