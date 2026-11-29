# MeroGarage: Master Plan

**Status:** Phase 1 (MVP build) started 29 Nov 2026. Field interviews were skipped; desk research is in `docs/specs/mvp.md` and the pilot is the proof. The `validation/` kit is kept for the pilot. · **Last updated:** 29 Nov 2026

| File | What's in it |
|---|---|
| **PLAN.md** (this file) | The business: vision, why it can be big, roadmap, expansion, money, team, legal, risks |
| **VALIDATION.md** | 4-week field test with interview scripts (English + Nepali), pilot, pricing test, go/stop rules |
| **BUILD-PLAN.md** | How to build it with Claude Code: stack, architecture, data model, sprints, quality bar |
| **CLAUDE.md** | Rules Claude Code follows in this project |

---

## 1. The idea in one paragraph

We start with simple software that helps Nepal's vehicle workshops run jobs and **bring customers back with service reminders** sent in the garage's name. Every job recorded builds a digital service history for that vehicle. Once thousands of garages and hundreds of thousands of owners are connected, the same network powers bigger businesses:
- parts ordering
- battery-health and vehicle-history reports for used-vehicle buyers, banks and insurers
- brand programmes for lubricant and parts companies
- fleet maintenance
- later, the same engine for other repair and service businesses

**Vision:** Nepal's operating system for vehicle care, and then for every business that services "things".

---

## 2. Why this can become a big business

| Fact | Why it matters |
|---|---|
| About **6.25 million** registered vehicles, **over 80%** two-wheelers; about 242,000 added in FY 2024/25 | Huge, growing number of vehicles that all need regular service |
| EVs are about **80%** of new car imports; **63,000+** EVs registered; electric two-wheeler imports up **131%** | New technology, new service needs, new data (battery health) |
| Workshops mostly run on paper; only **one** Nepal-made garage software found (GMS Nepal) | The market is open |
| Customers buy the lubricant **their mechanic recommends**; domestic brands hold about 35% | Oil and parts brands will pay to reach and reward mechanics |
| Smuggled parts are reportedly **twice** the genuine imports | Demand for trusted parts sourcing (a marketplace later) |
| NMB Bank requires **≥80% battery health** for used-EV loans; valuation and financing are the biggest hurdles in used-EV sales | Paid battery and vehicle-history reports |
| Insurers say EV claims are **about equal to premiums**; a separate EV policy is being designed | Insurers need repair data and cost control |
| About **59 million** QR payments in a single month | Garages and customers already pay digitally |

---

## 3. How it becomes huge: the flywheel

```
 Garages get a cheap tool that brings customers back
            │
            ▼
 Owners get reminders, digital receipts and service history (free)
            │
            ▼
 Owners prefer garages on the platform and tell others ──► more garages join
            │
            ▼
 More vehicles + more history data in one network
            │
            ▼
 Paid products: brand programmes, parts ordering, reports, fleet plans, finance referrals
            │
            ▼
 That money makes the garage tool cheaper and better ──► (back to the top)
```

**What protects us over time (moats):**
1. **The network** of garages *and* owners. Each side makes the other more valuable.
2. **Nepal's only cross-garage service and battery history**, shared only with the owner's consent.
3. **Distribution partners** (lubricant/parts brands whose reps visit garages daily).
4. **A Nepal-first product**: Nepali language, BS dates, offline-friendly, SMS/Viber, local payments.

---

## 4. Roadmap

| Phase | When | Goal | What we build | Money | Gate to the next phase |
|---|---|---|---|---|---|
| **0 Validate** | Weeks 1–4 | Prove garages want reminders and will pay | Nothing yet: paper + manual SMS pilot | – | VALIDATION.md: return rate ≥10% and ≥5 garages paid |
| **1 Garage app (MVP)** | Months 2–5 (about 10 weeks build + pilot) | 50 garages using it weekly in **one area** | Job cards, customers/vehicles, receipts, reminders, owner share link, daily report, web billing | Pilot subscriptions | ≥60% of garages active weekly after 8 weeks; ≥20 paying; reminders measurably bring customers back |
| **2 Paid + owner app + first brand** | Months 6–10 | 500 active garages in 3 cities | Paid plans, parts stock, staff roles, multi-branch, **EV battery log**, **owner app** (renewals, history, find/book a garage), Viber channel, **first lubricant/parts brand programme** | Subscriptions + brand programme | Monthly churn <4%; 1 signed brand contract; 50,000 owners reached |
| **3 Network products** | Months 11–20 | 3,000 garages nationwide; first marketplace + data revenue | **Parts ordering** (garages ↔ distributors), **battery-health certificate** and **vehicle-history report** (with consent), **fleet module**, IRD billing approval, bank + insurer pilots | + order commissions, report fees, fleet plans | Reports sold every month; 1 bank + 1 insurer live; parts orders growing month on month |
| **4 Trust layer of the vehicle market** | Year 2–3 | Become the default source of truth for vehicle condition in Nepal | **Valuation index** for used vehicles, **insurer repair network** workflow, **finance referrals** (banks lend: garage working capital, repair instalments), EV charging/service directory | + data/API fees, referral fees | Profitable unit economics; >10,000 garages |
| **5 New fields** | Year 3+ | Reuse the engine | Adjacent repair/service industries and regional markets (§5) | New lines | Each new field passes its own Phase 0 |

---

## 5. Room to expand: related fields

The core engine is **Customer + Asset + Job + Parts + Document + Reminder + History**. Any business that services "things" fits it. BUILD-PLAN.md §3 keeps the core generic so these can be added without a rewrite.

**Ring 1: the vehicle ecosystem (Phases 2–4)**
- Authorized two-wheeler and car dealer service centres (lighter version of the tool, or integration)
- Tyre, battery and lubricant shops; car wash/detailing
- Used-vehicle dealers (history + battery reports, listings)
- Fleets: taxis, ride-hailing drivers, delivery fleets, school buses, logistics, company and government fleets
- Spare-parts distributors and importers (marketplace, demand data)
- Lubricant and parts brands (mechanic loyalty, sell-through data)
- Insurers and surveyors (repair estimates, photos, approvals); banks (valuation, battery checks, collateral condition)
- EV ecosystem: charging operators directory/booking, battery refurbishers, recyclers (when rules come)
- Driving schools and roadside assistance/towing (partners)

**Ring 2: other repair and service businesses → sister project SajiloKaam** (decided 29 Nov). MeroGarage stays vehicles-only and connects to SajiloKaam later. The list below is kept for reference.
- Mobile and electronics repair shops
- AC / fridge / washing-machine repair
- Generator, inverter and **solar-plus-battery** installers (battery health again)
- Lift/elevator and building maintenance
- Home services (plumbers, electricians) with jobs, parts and reminders

**Ring 3: regional (later, with legal care)**
- Markets that also run on two-wheelers. Nepal's rules let IT companies invest abroad only after **three years of export income**, so plan regional expansion for year 3+ and get legal advice.

---

## 6. Money: how we earn

| Stream | Who pays | From phase | Price idea (to test) |
|---|---|---|---|
| Garage subscription | Garages | 1 | Free starter; **Rs 999–1,999/month** paid plans |
| Reminder message bundles | Garages | 1 | Quota included, top-ups after |
| Brand programmes (mechanic loyalty, scan-to-earn, sell-through data) | Lubricant/parts brands | 2 | Annual contracts |
| Parts ordering commission | Distributors | 3 | ~2–5% of order value |
| Vehicle-history and battery-health reports | Buyers, sellers, dealers, banks | 3 | Per report |
| Fleet plans | Fleet owners | 3 | Per vehicle per month |
| Data/API access (consent-based, aggregated) | Banks, insurers | 4 | Per call / annual |
| Finance referrals (the bank lends) | Banks | 4 | Referral fee |

**We never:** lend money ourselves, sell insurance without a licence, hold customers' money, or sell personal data.

**Unit economics (assumptions to test):** an average of about Rs 1,500 per paying garage (a mix of the Rs 999 and Rs 1,999 plans), with about 300 SMS a month. That SMS costs about Rs 255 (at about Rs 0.85 each), plus about Rs 50 cloud and Rs 150 support per garage. That leaves a gross margin of about Rs 1,040 (about 70%). If a field agent earns one month's fee per signed garage, payback is about 1.5 months, *as long as churn stays low.*

**Illustrative scenarios (not forecasts):**
- **Year 3 "base":** 5,000 paying garages × Rs 1,500 × 12 = Rs 90M; brand programmes Rs 20–40M; 50,000 reports × Rs 500 = Rs 25M; parts orders Rs 1B × 3% = Rs 30M. Total **≈ Rs 165–185M/year**.
- **"Huge" case (year 5+):** 15,000 garages, Rs 5B of parts orders, 200,000 reports a year, bank/insurer data and referrals, and 1–2 new verticals. This is the path to **Rs 1B+/year**, and it only happens if Phases 3–5 work. The garage app alone is a good business, not a huge one.

---

## 7. Metrics

**North-star metric:** *jobs recorded per week across all garages.* It shows real use and builds the history that powers everything else.

| Metric | Phase 1 target | Phase 2 target |
|---|---|---|
| Weekly active garages | 50 | 500 |
| Jobs per active garage per week | 15+ | 25+ |
| Reminder → customer came back (30 days) | ≥10% | ≥15% |
| Free → paid conversion | 40% of pilots | 30% of sign-ups |
| Monthly garage churn | <6% | <4% |
| Owners reached (unique phones) | 5,000 | 50,000 |
| Payback on sales cost | <3 months | <3 months |
| Later: parts order value, reports sold, brand contracts | – | Phase 3+ |

---

## 8. Team plan

| Phase | People |
|---|---|
| 0–1 | **You** (product, sales, field) + **Claude Code**; 1 part-time field helper; a trusted senior developer part-time to review security before launch |
| 2 | + 2 field sales/onboarding (mostly commission), 1 Nepali support person (Viber/phone), 1 full-stack developer (reviews Claude's code, owns releases), part-time designer |
| 3 | + partnerships lead (brands, distributors, banks, insurers), data/analytics person, 2–3 developers, city leads for new cities |
| 4+ | + finance/compliance lead, product managers per module (owner app, marketplace, data) |

The one hire to make early: **a field person who loves garages.** Software is cheap now; trust and onboarding are the real work.

---

## 9. Costs and funding

- **Phase 0:** transport, printing, a small SMS pack. No software spend.
- **Phase 1 monthly run-rate:** cloud about $50–100 (see BUILD-PLAN.md §10), SMS pay-as-you-go, field helper, accountant, company fees. Google Play developer account $25 one-time.
- **Paying for cloud from Nepal** needs a bank-issued dollar card; NRB annual limits apply.
- **Funding path:**
  1. Bootstrap Phases 0–1.
  2. Check the government's **3% startup loan** programme for registered startups (Rs 730M allocated in the FY 2025/26 budget; check current rules).
  3. Talk to angels/VCs once Phase 2 shows retention and paying garages.
  4. A brand partner may co-fund garage onboarding.

---

## 10. Legal and compliance (low-risk by design)

Confirm each point with a Nepali lawyer/accountant before launch.
- [ ] Register a **private limited company** (Office of Company Registrar), PAN/VAT, ward registration. Check eligibility as a registered **startup** under the startup policy.
- [ ] **Terms of service + privacy policy** (Nepali + English). The garage owns its customer data; we process it for the garage. Follow the Individual Privacy Act 2075 and Electronic Transactions Act 2063.
- [ ] **Consent** for reminders, easy opt-out, messages in the garage's name, no night-time SMS.
- [ ] **Cross-garage history only with the vehicle owner's consent.**
- [ ] Documents are **"Estimate" / "Receipt / Job Card"**, not "Tax Invoice", until we get **IRD billing-software approval** (planned for Phase 3). Garages keep issuing VAT bills from their approved system.
- [ ] No lending, insurance selling or holding money ourselves. Licensed partners do that.
- [ ] Bulk-SMS sender ID through the provider; follow provider/regulator rules.
- [ ] Google Play: the app is **consumption-only**; billing happens on our website.
- [ ] **Trademark** the brand name once chosen (Department of Industry).

---

## 11. Risks and what we do about them

| Risk | Early warning sign | What we do |
|---|---|---|
| Garages won't pay | Pilots use it but refuse plans | Brand-sponsored free tier; charge only for message bundles; focus on bigger multi-brand/EV garages first |
| Garages fear written records (tax) | "I don't want records" | Private by default; no tax-invoice framing; position it as a *customer reminder tool* |
| Slow sales | Onboarding a garage takes >1 visit | Distributor partnership; referral reward for garages; one-tap onboarding from past customer lists |
| Copycats (GMS Nepal, dealer systems, big apps) | Similar features appear | Owner network + history moat; speed; Nepali-first UX; brand partnerships |
| Data/privacy incident | Any leak or wrong-garage access | Row-level security tests, minimal data, audits, backups, human security review |
| Rule changes (IRD, privacy, SMS) | New directives | Monitor; adapt quickly; legal review each phase |
| Founder overload | Field work + building both slip | Hire the field helper early; keep scope tiny; Claude Code for building |

**Pivot rules:**
- After Phase 1, if <30% of garages use it weekly, pivot to the owner-side "vehicle wallet" or the fleet module.
- If garages use it but won't pay, switch to a brand-funded model.

---

## 12. Next 30 days

- [ ] Week 1: prepare the VALIDATION.md kit; visit 15 garages; book shadowing slots.
- [ ] Week 2: shadow 10 garages; interview owners, mechanics and customers.
- [ ] Week 3: run the manual reminder pilot with 20 garages.
- [ ] Week 4: paid offer, 3 distributor meetings, scorecard, decision.
- [ ] In parallel: shortlist 3 brand names (check the trademark database and domain availability), talk to an accountant about company registration, and open a dollar card for cloud tools.
- [ ] If GO: start BUILD-PLAN.md Week 0 with Claude Code.

---

## Sources
- Vehicles: [Nepal Drives: transport sector numbers](https://www.nepaldrives.com/by-the-numbers-understanding-nepal-s-transport-sector-before-the-new-policy) · [Republica: 4.7M motorcycle registrations](https://myrepublica.nagariknetwork.com/news/motorcycles-dominate-nepals-roads-with-47-million-registrations-84-22.html)
- EVs: [Kathmandu Post: EV boom outpaces workforce](https://kathmandupost.com/money/2026/05/13/nepal-ev-boom-outpaces-infrastructure-and-skilled-workforce) · [63,000+ EVs registered](https://www.en.meroauto.com/nepals-electric-vehicle-count-surpasses-63000-units/) · [E-scooter imports +131%](https://www.en.meroauto.com/nepals-electric-scooter-market-booms-as-imports-jump-131/) · [Scooter brands exiting](https://www.en.meroauto.com/electric-scooters-struggle-in-nepal-despite-ev-boom/)
- Parts & lubricants: [Smuggled parts vs genuine](https://kathmandupost.com/money/2026/08/10/traders-complain-of-policy-uncertainty-poor-infrastructure-in-ev-market) · [Lubricant market (mechanics influence)](https://old.newbusinessage.com/MagazineArticles/view/2417)
- Banks & insurers: [NMB used-EV loans (≥80% battery health)](https://www.en.meroauto.com/nmb-bank-launches-used-ev-financing-offers-loans-up-to-rs-3-5-million/) · [Used-EV valuation hurdles](https://www.en.meroauto.com/valuation-financing-biggest-burdles-in-used-ev-sale/) · [Insurers: EV claims vs premiums](https://en.beemapost.com/2026/06/13797/) · [Separate EV insurance policy](https://myrepublica.nagariknetwork.com/news/nia-mulls-separate-insurance-policies-for-evs-and-petroleum-powered-vehicle-72-69.html)
- Competition: [GMS Nepal](https://gmsnepal.com.sasainfosys.com/)
- Payments & tools: [QR payments (Kathmandu Post)](https://kathmandupost.com/money/2026/06/17/a-cashless-shift-in-nepal-brings-new-ease-and-new-risks) · [Google Play merchant gap for Nepali companies](https://kathmandupost.com/money/2026/11/09/nepal-s-game-developers-seek-tax-relief-google-access-to-scale-globally) · [Sparrow SMS pricing](https://sparrowsms.com/blog/sparrow-sms-bulk-sms-offer/)
- Rules: [IRD e-billing threshold](https://ictframe.com/?p=114453) · [Nepal e-invoicing booklet](https://www.vatupdate.com/2026/09/20/nepal-e-invoicing-e-reporting-country-booklet/) · [NRB: IT firms investing abroad](https://www.b360nepal.com/detail/27305/nrb-authorises-nepali-it-firms-to-open-foreign-branches-transfer-equity)
