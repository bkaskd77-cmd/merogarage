# Step 2 spec: Customers & vehicles

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Built, in review** (branch `step-2-customers-vehicles`) · 29 Nov 2026
Pain solved: records live in paper notebooks; no history per vehicle (see `mvp.md`).
Owner decisions (29 Nov): plate + phone + name required · consent asked now (off by default) · silent cross-garage link now.

## 1. Goal
A garage finds any vehicle in **2–3 seconds** (by plate, phone or name) and adds a new vehicle + customer in **under 30 seconds**.

## 2. Users
All staff (owner, manager, mechanic, cashier) can **add, view and edit** customers and vehicles (`customer.write`, already in the role matrix). Only **owner/manager can archive**. Staff of another garage can never see or change anything (row-level security + tests).

## 3. Screens and steps
1. **Home → search box** at the top, plus a big **"+ New vehicle"** button. Shows the 20 most recent vehicles.
2. **Search** (one box): type a plate in any style (`ba 86 pa 1234`, `बा ८६ प १२३४`), the last digits of a plate (`1234`), a phone (or its last digits) or a name. Results appear as you type, 20 at a time ("load more").
3. **New vehicle** (one screen):
   - Plate (big field, Nepali or English keyboard), shown back in clean form: `BA 86 PA 1234` / `बा ८६ प १२३४`.
   - Vehicle type: **Two-wheeler** (default) / Car-jeep / Other. Guessed from the plate letter when possible (प/फ/ब = two-wheeler).
   - Make (quick picks: Honda, Bajaj, Yamaha, TVS, Hero, Suzuki, Royal Enfield, KTM, Yatri, NIU, Other) + model (free text). Fuel: Petrol (default) / Electric.
   - Customer phone (**required**). If the phone is already a customer of this garage, their name fills in and the vehicle is added to them.
   - Customer name (**required**). Plate, phone and name must all be filled before saving.
   - Reminder consent: "Customer agrees to service reminders by SMS". **Off by default.** Stores who ticked it and when.
   - Save.
4. **Vehicle page:** plate, make/model, type, fuel, owner (tap to call), notes, edit. "History" shows jobs once Step 3 is built.
5. **Customer page:** name, phone (tap to call), their vehicles, consent status (can be withdrawn any time), notes, edit.
6. **Archive** (owner/manager): hides a customer or vehicle from lists; nothing is hard-deleted. History stays.

## 4. Rules and edge cases
- **One customer per phone per garage.** A father with 3 bikes = 1 customer with 3 vehicles.
- **One vehicle per plate per garage.** If the plate already exists, open it instead of making a duplicate.
- **Vehicle sold to another customer:** "Change owner" on the vehicle page. History stays with the vehicle.
- **Plate typed wrongly:** edit the plate any time. The clean key is recalculated on the server.
- **Plate the normalizer doesn't recognise:** still saved (raw text kept), shown with a small "check plate" mark. It needs at least one digit.
- **Phone:** Nepali mobile only (98/97/96…). Stored as `+977…`, shown masked in logs.
- **Cross-garage link:** each vehicle is silently linked to a global vehicle record by plate (no personal data). **Nothing from other garages is shown** in Step 2. Cross-garage history needs owner consent and comes later.
- Not in Step 2: bluebook/insurance dates and BS date picker (Step 5), odometer (Step 3 job card), camera plate reading (later), customer data erase (before pilot, Step 7).

## 5. Plate normalizer (`packages/core/plate`)
Turns any way of writing a plate into one key, so the same vehicle is always found.
- Accepts old zonal plates (`बा २ प १२३४`, `Ba 2 Pa 1234`), provincial plates (`बागमती प्रदेश ०१-००२ प ५६७८`, `Pradesh 3 …`) and Latin embossed plates.
- Steps: Unicode clean-up → Nepali digits to 0–9 → split letters/digits, drop spaces, dots and hyphens → Nepali letters to Latin codes (zones: ME KO SA JA BA NA GA LU DHA RA BHE KA SE MA; classes: KA CHA PA KHA JA PHA GA JHA BA GHA NYA YA; province names → P1–P7) → uppercase → remove leading zeros in number groups → join with `-`.
- Example: `बा ८६ प १२३४`, `ba86pa1234`, `BA-86-PA-1234` → key `BA-86-PA-1234`.
- Common spelling variants are accepted (`CA`/`CHA`, `FA`/`PHA`, `DH`/`DHA`).
- **One shared test file (60+ cases)** runs against both the app version (TypeScript) and the server version (SQL), so they can never disagree.
- Display: the key is shown in Latin (English UI) or Devanagari (Nepali UI).

## 6. Data (generic core, rule 10)
- `customers`: org_id, name, phone (E.164, unique per garage), notes, archived_at, created_by.
- `assets`: org_id, customer_id, asset_type = `vehicle`, `identifier_raw` + `identifier_key` (generic: plate today; serial/IMEI for other verticals later), attributes jsonb (vehicle type, make, model, fuel), global_vehicle_id, archived_at.
- `global_vehicles`: plate key, no personal data; written only by the server.
- `consents`: customer_id, scope `reminders`, granted, at, source, by (staff), revoked_at.
- Indexes on org_id + phone, org_id + identifier_key, org_id + created_at. Lists are always paged (max 50).
- The plate key is computed **on the server** (trigger), never trusted from the app. Every create/edit/archive is written to `audit_log`.

## 7. Done when
- [x] Plate normalizer: 90 test cases pass in TypeScript **and** SQL (dev DB).
- [x] Security tests: 36/36 pass on dev (garage B blocked; mechanic can't archive; anonymous gets nothing).
- [x] Search under 1 second: 1–5 ms with 200 vehicles, 21–44 ms with 20,000 (measured on dev, rolled back). Persistent seed: `supabase/seed/dev_vehicles.sql`, run after the first test login.
- [ ] Add vehicle + new customer in under 30 seconds on a cheap Android phone (needs the test login on a phone).
- [x] Every new string in Nepali and English; typecheck, lint, 138 unit tests and Android bundle build pass locally. CI runs on push.
- [x] Security advisor: no new warnings (one expected INFO for `global_vehicles`).
