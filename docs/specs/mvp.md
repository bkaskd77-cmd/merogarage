# MVP spec: Garage App v1 (Phase 1)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Steps 1–6 done; Step 7 waiting** — superseded by `docs/blueprint/platform-blueprint.md` for what comes next · 29 Nov 2026

## 1. Pain points (from desk research)

| Who | Pain | Evidence |
|---|---|---|
| Garage owner | Customers forget service, so repeat business is lost; nobody reminds them | No local tools; reminders are the core of global garage software |
| Garage owner | Records live in paper notebooks that get lost, with no history per vehicle | Only 1 local garage software found; most garages use paper |
| Garage owner | **Credit (udharo)** is tracked by memory or notebook, so money is lost | Credit/working capital is a top mechanic pain (India garage-credit startups) |
| Garage owner | Doesn't know today's income or which work pays | Small, unorganised shops |
| Garage owner | Parts sourcing is slow and fake parts are common | Smuggled parts ~2× genuine imports (Nepal); counterfeits (India) |
| Vehicle owner | **Doesn't trust the bill**: no estimate, no reference price | Itemised bills build trust; consumer-court cases in Nepal |
| Vehicle owner | Forgets service, bluebook and insurance renewal dates | Common; fines for late renewal |
| Vehicle owner | Waits without updates ("is it ready?") | Common workshop complaint |
| Vehicle owner (EV) | Doesn't know battery health; resale and loans need it | NMB Bank requires ≥80% battery health for used-EV loans |

## 2. v1 goal
A small garage records jobs in **under 60 seconds** and gets **customers back through reminders**. The owner gets an estimate to approve, status updates and a receipt by link.

## 3. v1 features (in build order; each step is reviewed before the next)

| Step | Feature | Pain solved |
|---|---|---|
| 1 | **Foundation**: phone OTP login, garage setup, staff roles, secure database (row-level security + tests), CI | Security, scale |
| 2 | **Customers & vehicles**: add fast, search by plate/phone/name, vehicle history | Lost records |
| 3 | **Job cards**: complaint, work and parts lines, photos, status; **estimate link → owner approves** | Trust, "is it ready?" |
| 4 | **Receipt + payments + udharo**: cash/QR/credit, balance per customer, "payment due" list | Lost credit money |
| 5 | **Reminders**: service-due (days/km), bluebook and insurance dates, SMS in the garage's name, results tracked | Repeat customers |
| 6 | **Today screen**: income, jobs, dues, reminders sent/returned. Offline mode for jobs. Speed pass on cheap phones | Visibility, bad internet |
| 7 | **Pilot release** to 5–10 real garages, then measure | Proof (replaces field interviews) |

**Not in v1:** stock, staff commissions, multi-branch, EV battery log (v1.1), owner app, parts ordering, tax invoices (need IRD approval), iOS, web dashboard.

## 4. Success after the pilot (8 weeks)
- ≥60% of pilot garages use it weekly
- ≥15 jobs per garage per week
- ≥10% of reminded customers come back
- ≥5 garages agree to pay

## 5. Design rules
- Nepali first, English toggle. Big buttons, few taps, works on cheap Android phones and weak internet.
- The customer never needs to install anything: they get a link by SMS.
- Documents say "Estimate" / "Receipt", never "Tax Invoice".
- All rules in CLAUDE.md apply: security, no-breaking, step by step.

Sources: [YourStory: Partnr garage credit](https://yourstory.com/2025/10/digitising-local-garages-how-partnr-is-empowering-unorganised-mechanics) · [Autocar Pro: itemised bills](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892) · [Entrepreneur: 2W aftersales](https://www.entrepreneur.com/en-in/news-and-trends/heres-why-indias-two-wheeler-aftersales-market-needs-a/341300) · [Ratopati: CG Motors consumer case](https://english.ratopati.com/story/85023/consumers-victory-over-cg-motors-negligence-and-bullying) · [Kathmandu Post: smuggled parts](https://kathmandupost.com/money/2026/08/10/traders-complain-of-policy-uncertainty-poor-infrastructure-in-ev-market) · [NMB used-EV loans](https://www.en.meroauto.com/nmb-bank-launches-used-ev-financing-offers-loans-up-to-rs-3-5-million/) · [GMS Nepal](https://gmsnepal.com.sasainfosys.com/)
