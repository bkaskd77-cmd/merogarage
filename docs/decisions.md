# Decisions log
One line per decision: date, decision, why. Newest first.

| Date | Decision | Why |
|---|---|---|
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
