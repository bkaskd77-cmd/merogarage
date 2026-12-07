# MeroGarage platform blueprint

Owner: Claude (PM/architect) · Approver: you · Status: **Approved 30 Nov 2026** · 30 Nov 2026
Based on: `docs/research/2026-11-30-stakeholder-research.md` (all stakeholders, sources), `PLAN.md`, and the owner's decisions of 30 Nov 2026.

## 1. What we are building
**A bridge between everyone who keeps Nepal's vehicles running.** Garages, dealers' service centres, used-vehicle dealers, parts sellers, fleets and vehicle owners each get the tools they need, and the platform connects them so they help each other and the customer.

The research's main finding shapes everything: **almost every stakeholder needs facts that are born on a garage job card** (kilometres, parts used and where they came from, photos, EV battery health). Nobody in Nepal keeps one vehicle record across brands and garages. So the garage stays at the centre, and the record it creates is what the whole network runs on, shared only with the owner's consent.

## 2. Principles (every module follows them)
1. **Bridge, not shop.** We connect and record. We never sell parts or vehicles, take a cut of a sale, deliver goods, or hold stock.
2. **Money goes direct.** Customers pay a business straight into that business's own QR or bank account; we record it. We never collect or pass on other people's money (that needs an NRB licence). Our only income is our own service fee, billed from our website.
3. **No lending, insurance selling or holding money** (CLAUDE.md rule 8). Licensed partners do that.
4. **Each business owns its customers.** A garage's customers are never shown or marketed to anyone else.
5. **Data crosses between businesses through three gates only:** the owner's consent, a direct business link (e.g. a garage's parts request to a seller), or anonymous statistics.
6. **Verify before trust.** A business is visible to others only after a check (PAN, shop). Unverified data is never shown as fact (GoMechanic failed on this).
7. **Capture on every job, quietly.** Data not recorded today cannot help anyone tomorrow.
8. **Nepal-first and cheap-phone-first:** Nepali + English, BS dates, offline, small app; desktop screens only where a stakeholder works at a desk.

## 3. Who uses it and what each gets
| User | Gets | Pays? |
|---|---|---|
| **Garage** (default type) | Job cards, customers and vehicles, estimates/receipts, payments and udharo, reminders, Today, offline; later parts requests, battery readings, certificates | Subscription |
| **Dealer service centre** | Garage tools + bookings, brand/warranty fields, parts-delay messages to customers, service campaigns, branches, cross-brand service desk for multi-brand groups | Subscription (often via the distributor) |
| **Used-vehicle dealer** | Vehicles for sale (own list), request inspection/battery certificates, certificate wallet, ownership-transfer checklist | Subscription / per certificate |
| **Parts seller** (retailer, distributor, dealer parts desk) | Requests from garages, quotes and replies, own price list (private), "usually in stock" listings with last-confirmed date, garage credit accounts | Subscription |
| **Fleet** (logistics, school, tour, municipality, rider groups) | My vehicles, due dates, repair approvals, spend and fuel, audit-ready reports | Subscription |
| **Vehicle owner** (a person) | My vehicles, service records, renewal dates (tax, insurance, bluebook, pollution), consents, approve estimates, status | Free |
| **Partners** (banks, insurers, brands) | Certificate QR check page now; consented reports and programmes later, by contract | Contract |

## 4. Access design: one login, many businesses, hard walls
- **One person, one login** (phone + code). A person can belong to several businesses and switches between them; they never mix.
- **A business switches on one or more business types**: garage, dealer service centre, used-vehicle dealer, parts seller, fleet. Types **add tabs; they never copy data**. A garage-only user never sees dealer or parts-seller screens.
- **How a type is switched on:** garage, fleet, used-vehicle dealer and parts seller by self sign-up (visible to other businesses only after verification); dealer service centre after brand authorisation is checked; partners by contract only.
- **Roles inside a business:** owner/manager (money, reports, settings), front desk (jobs, payments), technician (own jobs, few fields), accountant/cashier, plus type-specific roles (e.g. parts desk, fleet approver).
- **Common combinations** feel like one app: garage + parts counter (one stock list, a part goes on a job or a counter sale); dealer group with showroom + service + exchange (one customer list, roles keep sales staff out of service money); transport company with its own workshop (fleet + garage; internal jobs carry costs, not bills).
- **Vehicle owner** is a person without a business; claims a vehicle with a code from the garage's link; sees only their own vehicles and records.

## 5. Billing and payments
- **Billing for every business type:** garage estimates/receipts (built), parts-seller quotes and sales records with garage credit accounts, dealer service bills and booking deposits, fleet approvals and spend.
- **Payments:** the bill/link page shows the business's **own** QR; the payment is recorded against the bill. Later, with a payment company's partnership, payments are confirmed automatically. Money never touches our account.
- **Locked documents:** numbered in sequence, never edited or deleted after issue, cancellations recorded, audit log, QR check. This is built to **IRD's billing rules** so we can apply for **IRD billing-software certification** before serving VAT-registered dealers and parts sellers. Until certified: "Estimate" / "Receipt" only, never "Tax Invoice" (rule 5).
- **Our own fee:** subscriptions billed on our website (QR / bank); no buy buttons in the app (Google Play rule).

## 6. Parts network (bridge, decided 30 Nov 2026)
1. **Part requests first.** A garage sends a request (vehicle model/year/chassis, part name, photo) to sellers it chooses or verified sellers nearby. Sellers reply: have it, price, ready when. Every answer is fresh; sellers need no digital stock list. The requests build our parts catalogue from real demand.
2. **Then seller listings with "last confirmed" dates.** Sellers and dealers list what they usually carry (oil, filters, brake parts, batteries, tyres, genuine EV parts). Each listing shows when it was last confirmed and hides itself if not re-confirmed. Prices stay private to the seller's chosen garages.
3. **Later, trust signals from real data:** seller response time and how often the part was really there; "genuine" only when the brand/dealer confirms (QR).
- Owners do not buy parts through the platform at first (protects the garage's role and avoids fake parts).
- Legal: a lawyer confirms the E-Commerce Act 2081 position (likely portal registration + showing our business details) **before seller listings are visible to everyone**; this needs the registered business (decision pending).

## 7. Six foundations (build before any new stakeholder module)
| # | Foundation | What changes in our system | Why first |
|---|---|---|---|
| F1 | **Business types, memberships, roles, verification status** | `organizations.type` (one value today) → a set of enabled types per business; roles per type; verification status and checks | Adding types later means rewriting every permission |
| F2 | **Owner identity and vehicle claim** | Owner accounts separate from a garage's customer record; claim a vehicle by code from the link | Consent needs a real person to give it |
| F3 | **Consent ledger** | Today's `consents` (reminders, history share) → purpose, recipient, scope, expiry, withdraw, log of every share | Every cross-business flow and the Privacy Act depend on it |
| F4 | **Vehicle identity** | Plate key that handles Devanagari + English plates (built) **plus chassis number** as the stable identity; global vehicle record without personal data (built) | Embossed-plate script is disputed; the chassis never changes |
| F5 | **Locked documents with QR check** | Document numbering, no-delete, cancellations, audit (receipts are partly there) generalised for bills, quotes and certificates | Certificates, VAT bills and IRD certification all need it |
| F6 | **Structured capture on every job** | Odometer (partly built), battery health (value, method, device), before/after photos (built), each part with its source, labour lines | The data the network runs on |

## 8. Build order (each step: its own spec, reviewed parts, behind a feature flag)
| Step | Module | Why here |
|---|---|---|
| 0 | **Foundations F1–F6** | Cheap now, expensive later |
| 1 | **Garage depth:** udharo the customer confirms (with ageing), battery readings, parts source on lines, PDF estimate/receipt, reports | Core user's top pains |
| 2 | **Vehicle owner account:** my vehicles, records, renewal dates, consents, approve estimates | The consent gateway; reuses the link page |
| 3 | **Fleet workspace:** many vehicles, due dates, approvals, spend, reports | Reuses owner side; fleets bring jobs to garages |
| 4 | **Parts network:** requests → replies → seller workspace with credit accounts → listings with last-confirmed dates | Garages' second-biggest pain, without stock or payments |
| 5 | **Certificates + used-vehicle dealer workspace:** inspection report, battery certificate signed by the verified garage/centre, QR check, owner-consented sharing; pilot with 1–2 EV service centres and one bank | Closest to money (NMB already asks for a battery certificate + service record); can move before Step 4 if a bank/EV distributor wants it early |
| 6 | **Dealer service-centre extras:** bookings, brand/warranty, parts-delay messages, campaigns, branches, cross-brand desk | Sell to multi-brand EV groups once certificates prove value |
| 7 | **Partner layer:** brand mechanic programmes + genuine-part QR, insurer estimates/evidence, anonymous statistics, consented bank reports, partner API | Needs many mechanics, contracts and a lawyer's review |
| Web | **Desktop screens** for dealers, parts sellers, fleets and owners/managers | Where those users work at desks (research: dealers have accounting/ERP but no customer layer); added per module, not before |

**Order update (7 Dec 2026):** Step 2 was mostly built in the foundations, so Step 4 (parts) comes next, **garage side first**; seller replies wait for the lawyer (E-Commerce Act 2081). Then Step 3. Step 5 waits for a bank/authorised-centre partner. See `docs/decisions.md`.

Release work (live database, backups, SMS login, Google Play; `docs/specs/step7-pilot.md` Parts C–F) waits until the owner asks for it.

## 9. What we will not build
Lending, buy-now-pay-later, insurance sales · wallets, escrow or reward points held by us · parts warehouse or parts delivery · buying or selling vehicles · doorstep service operations · public garage ranking before verification · "not stolen" badges · "Tax Invoice" before IRD certification.

## 10. Architecture (keeps today's stack)
- **Supabase** (Postgres + RLS per business, Auth, Storage), **Expo** app (Android first, offline), **Cloudflare Worker** for public pages (link page, certificate QR check), `packages/core` for shared rules.
- **Generic core** stays: businesses, people, assets (vehicles via `attributes`), documents, consents, events; vehicle specifics stay in type schemas (rule 10) so SajiloKaam and other verticals fit later.
- **Every module = tables + RLS + SQL tests + core rules + screens**, as in Steps 1–6 so far. Cross-business reads only through consent/link checks in the database, never in the app.
- **Partner API** is a later layer on the same database rules (Step 7).

## 11. Checks before the related step (owner / lawyer / tax adviser)
| Check | Before |
|---|---|
| Register the business (decision pending): needed for SMS sender ID, e-commerce portal, IRD certification, billing | Step 4 listings, Step 5 certificates, any release |
| Lawyer: E-Commerce Act position of the parts bridge | Step 4 public listings |
| Tax adviser: what counts as an "invoice" for non-VAT garages; IRD certification path | Step 1 PDF bills; dealers/parts sellers |
| Lawyer: foreign cloud under the 2081 Cloud Directive; certificate wording (issuer is responsible, not us); fees from banks/insurers need a licence? | Step 5, Step 7 |
| NRB: payment confirmation through a payment company without holding money | Automatic payment confirmation |

## 12. Questions the pilot visits must answer
The research lists 12 (udharo share and delays; how garages buy parts and credit days; what garages pay; VAT/PAN billing today; owners' consent and message channel; buyers' and recondition houses' interest in certificates; banks' acceptance of certificates; dealers' systems and franchise limits; insurers' interest; brands' mechanic programmes; fleets' approvals and audits; how due dates are tracked today). They decide scope and order within the steps above.

## 13. How this changes our current documents (after approval)
- `CLAUDE.md`: current phase = "Platform build: foundations, then stakeholder modules (blueprint)".
- `docs/specs/mvp.md` and `step7-pilot.md`: pilot/release steps marked as waiting.
- `docs/decisions.md`: blueprint decisions logged.
- Next spec: **F1–F6 foundations**, broken into reviewed parts.
