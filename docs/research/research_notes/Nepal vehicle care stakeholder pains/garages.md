# Independent vehicle garages/workshops in Nepal (2W, 4W, EV): operations, pains, software, willingness to pay, India analogs

Research date: 30 Nov 2026. Confidence tags: [High] = primary/official or multiple consistent sources; [Medium] = single credible source, secondhand official data, or interested-party claim; [Low] = aggregator, old, or conflicting. "EST" = the number is an estimate, not a count.

## 1. How many garages exist in Nepal, by type, and how big are they?

### Takeaway
No current official count of garages exists in public sources. The best proxies are the vehicle fleet (6.25 million registered, over 80% motorcycles), the 2018 economic census (repair is bundled with vehicle trade), and an unpublished-total 2015 CBS workshop survey. The market is overwhelmingly two-wheeler, informal and word-of-mouth driven. EV service is concentrated in authorised dealers, and independent garages are mostly not trained for EVs.

### Cited Findings
**Vehicle fleet (demand side)**
- [Medium-High] 6,249,732 registered vehicles as of mid-March 2026, of which more than 5 million are motorcycles (over 80% of the fleet). The source is the National Transport Policy 2083 as reported by Ekantipur; I did not read the policy itself. — [Ekantipur, 27 May 2026](https://ekantipur.com/business/2026/05/27/en/more-than-5-million-motorcycles-registered-in-nepal-16-58.html); [Nepal Drives](https://www.nepaldrives.com/by-the-numbers-understanding-nepal-s-transport-sector-before-the-new-policy)
- [Medium] An earlier DoTM snapshot gave 4.7 million motorbike registrations, with 196,211 motorbikes added in FY 2024/25. — [myRepublica](https://myrepublica.nagariknetwork.com/news/motorcycles-dominate-nepals-roads-with-47-million-registrations-84-22.html)
- [Medium] Two-wheeler imports rose 25.68% in the first four months of FY 2025/26 (headline only). — [Annapurna Express](https://theannapurnaexpress.com/story/60245)
- [Medium] 63,280 registered EVs as of FY 2082/83. DoTM says its central office has no updated nationwide record of EV registrations, so this count may be low. — [Ekantipur, 30 Jul 2026](https://ekantipur.com/business/2026/07/30/en/63000-electric-vehicles-ply-on-nepali-roads-17-11.html); [MeroAuto](https://www.en.meroauto.com/nepals-electric-vehicle-count-surpasses-63000-units/)
- [Medium-High] EVs are nearly 80% of newly imported four-wheeler passenger vehicles, according to a Ministry of Physical Infrastructure and Transport study. — [Kathmandu Post, 13 May 2026](https://kathmandupost.com/money/2026/05/13/nepal-ev-boom-outpaces-infrastructure-and-skilled-workforce)
- [Medium] The NAIMA Mobility Expo (Aug 2026) offered 18 new two-wheeler brands and 29 four-wheeler brands, a sign of growing brand fragmentation (headline). — [Kathmandu Post, 11 Aug 2026](https://kathmandupost.com/money/2026/08/11/naima-mobility-expo-opens-today-18-new-two-wheeler-29-four-wheeler-brands-on-offer)

**Garage and establishment counts (supply side)**
- [Medium] The National Economic Census 2018 found that Section G, "Wholesale and retail trade and repair of motor vehicles and motorcycles", was the largest section, with about 498,000 establishments (53.9% of all). Repair is not separated from general retail here. ISIC 4520 (maintenance and repair of motor vehicles) and 4540 (sale, maintenance and repair of motorcycles) are reported subcategories, but I could not extract their counts. — [NEC 2018 analysis, CBS via stat.go.jp](https://www.stat.go.jp/info/meetings/nepal/pdf/fnec2018analys.pdf); [NEC 2018 tables](https://www.stat.go.jp/info/meetings/nepal/pdf/fnec2018tables.pdf)
- [High that it exists; national total not retrieved] CBS ran a 2015 survey of motor vehicle and motorcycle workshops covering workshops registered with any government body. The microdata portal timed out when I tried to fetch it. — [NSO Microdata Catalog 73](https://microdata.nsonepal.gov.np/index.php/catalog/73)
- [Medium] An occupational-health study sampled 400 auto mechanics in Kathmandu garages. Its sampling frame came from the **Nepal Auto Mechanics Trade Union** list, which the authors say was not recently updated, so newer workshops may be missing. This shows that an organised mechanics' union exists. — [IJOSH, NepJOL](https://nepjol.info/index.php/IJOSH/article/download/33495/28348)
- [Low, 2018] Kathmandu has mechanics and service stations "in almost every corner". Customers find mechanics mainly by word of mouth, and some shops are "slowly" moving to digital platforms. — [Business 360, Sep 2018](https://www.b360nepal.com/detail/5828/more-than-just-grease-junkies)

**Authorised vs independent; EV service**
- [Medium-High] Most EV servicing is concentrated in authorised dealerships and a few urban technical centres. Apart from a few established importers, most EV companies have no authorised service facilities, so customers struggle to find workshops. Outside major cities there are few trained technicians, little diagnostic equipment, and no standardised repair systems. — [Kathmandu Post, 13 May 2026](https://kathmandupost.com/money/2026/05/13/nepal-ev-boom-outpaces-infrastructure-and-skilled-workforce)
- [Medium] Organised two-wheeler chains are emerging. Bike Repairs Nepal brought the "Smart Garage" franchise to Satungal, Chandragiri (Kathmandu) and announced a customer mobile app. — [TechLekh](https://techlekh.com/smart-garage-service-nepal)

### Inferences
- Registrations are cumulative, and Nepal appears not to remove scrapped vehicles, so the active fleet is smaller than 6.25 million. Even so, roughly 4–5 million motorcycles and scooters means two-wheeler workshops far outnumber car workshops. This is an inference from the fleet mix, not a garage count.
- EVs are now the majority of new four-wheeler imports, so the car-service mix will shift sharply toward EVs within about 3–5 years. Independent garages risk losing those customers to authorised dealers unless they gain EV skills and tools.
- A union-based sampling frame and the CBS "registered workshops" scope suggest many garages are unregistered or informal. That has consequences for PAN/VAT billing (see Q2).

### Gaps
- No current national or Kathmandu Valley garage count was found. A search-engine summary attributed "about 1,000–1,200 repair garages in Kathmandu Valley, informal market about twice the formal one" to a 2026 Kathmandu Post article. When I fetched that article, the figure was not in it, so treat it as **unverified**.
- No data was found on typical garage size (mechanics per garage, vehicles per day) or revenue levels in Nepal. The 2015 CBS workshop survey report (NSO catalog 73) probably has employment and output tables. It is worth downloading manually, since the server refused automated connections.
- No split between two-wheeler and four-wheeler garages, or between multi-brand and authorised, was found.

## 2. What are the main daily pains?

### Takeaway
The best-documented pains are (a) fake and smuggled parts, which hurt trust and margins; (b) the EV skills and parts gap; (c) skilled-staff shortage driven by migration abroad; (d) pricing disputes and low customer trust; and (e) a market-wide unsecured credit (udharo) crisis with almost no legal recourse. Garage-specific evidence on udharo, record keeping and customer retention in Nepal is **thin**. Most of it is inferred from general trade reporting and Indian analogs.

### Cited Findings
**Fake, grey and smuggled parts**
- [Medium; interested party] Nirakar Shrestha, executive director of Laxmi Group (official Hyundai distributor), said illegal spare parts entering through the southern border are about **twice the volume of genuine parts** imported formally. He described illegal traders who "bring spare parts from the Indian market in bags", a grey market that "has been increasing gradually", and customers who find it hard to tell whether parts are genuine. — [Kathmandu Post, 10 Aug 2026](https://kathmandupost.com/money/2026/08/10/traders-complain-of-policy-uncertainty-poor-infrastructure-in-ev-market)
- [Medium] Police seized counterfeit Tata auto parts "worth crores" in Banepa and arrested a trader in August 2026. Officials linked counterfeit parts to accidents and lost revenue. — [ShareSansar, 7 Aug 2026](https://www.sharesansar.com/newsdetail/police-seize-counterfeit-tata-auto-parts-worth-crores-in-banepa-illegal-trader-pote-arrested-2026-08-07)
- [Medium, 2022] Police arrested the owner of New Prakash Auto Traders (Dhungeadda) for selling counterfeit Tata parts. Customers had long complained about duplicate Tata parts. — [ShareSansar, 29 Dec 2022](https://www.sharesansar.com/newsdetail/fraud-alert-to-tata-vehicle-owners-nepal-police-arrests-owner-of-new-prakash-auto-traders-from-dhungeadda-for-selling-counterfeed-tata-parts-2022-12-29)
- [Medium, 2023] Rupandehi spare-parts traders submitted a demand letter asking the government to control smuggling of parts from India. — [ShareSansar, 10 Feb 2023](https://www.sharesansar.com/newsdetail/traders-of-automobile-spare-parts-urge-government-to-control-illegal-smuggling-of-parts-from-india-submits-demand-letter-to-dao-rupandehi-2023-02-10)
- [Medium; undated] Parts are smuggled through the open border at Sunauli and other checkpoints, including Pashupatinagar and Bhadrapur, costing millions in revenue. — [Nepali Times](https://nepalitimes.com/business/illegal-spare-part-import); [Nepal Drives](https://www.nepaldrives.com/illegal-import-spare-parts-sunauli-border-government-revenue)
- [Low, older, likely 2010s] The informal sector dominates the parts market. Fake look-alike parts are predominant, low prices lure customers, and hologram stickers are easily imitated. — [Himalayan Times](https://thehimalayantimes.com/ampArticle/7414)

**EV skills and EV parts**
- [Medium-High] Ordinary mechanics cannot safely work on high-voltage EV systems. A 2025 Training Needs Assessment (SET4NPL project) found that most EV training is limited to employees of vehicle companies, leaving independent mechanics out. The project planned to train 100 mechanics in 2026. — [Mitigation Action Facility](https://mitigation-action.org/news/nepal-strengthens-partnerships-to-build-a-workforce-for-the-electric-mobility-transition/)
- [Medium] A formal EV curriculum is being developed under the private sector, and a sector skills committee member said there is a shortage of skilled EV technicians. — [Ekantipur, 28 Feb 2026](https://ekantipur.com/technology/2026/02/28/en/program-to-produce-technical-manpower-related-to-evs-underway-47-54.html)
- [Medium] A dealers' association official waited **four months** for a battery management system replacement for an electric scooter. EVs that break down outside Kathmandu may need towing to the capital, and commercial vehicles can sit idle for months. Even minor components often come from China or India. — [Ratopati English](https://english.ratopati.com/story/74498/nepals-leap-in-ev-use-without-infrastructure-and-policy)
- [Medium-High] Experts call for battery health assessment protocols, certified battery repair and refurbishment, and rules for transporting and storing damaged batteries. Batteries are nearly half of an EV's price. — [Kathmandu Post, 13 May 2026](https://kathmandupost.com/money/2026/05/13/nepal-ev-boom-outpaces-infrastructure-and-skilled-workforce)

**Staff skills and turnover**
- [Low-Medium, 2016] Hundreds of trainees from a Lazimpat garage set up their own shops, and some went abroad for more money, "creating a dearth of mechanics". This is one garage's account. — [Kathmandu Post, 28 May 2016](https://kathmandupost.com/miscellaneous/2016/05/28/the-tinkerman)
- [Medium; not garage-specific] Employers can find unskilled workers but face a "huge shortage" of skilled and semi-skilled workers, and the skilled workers they do find are mostly those who could not go abroad. The Department of Foreign Employment's director general says almost all sectors face a skilled-manpower crunch. — [Kathmandu Post, 16 Aug 2026](https://kathmandupost.com/money/2026/08/16/nepal-s-labour-market-caught-between-jobless-workers-and-worker-shortages); [myRepublica](https://myrepublica.nagariknetwork.com/news/industries-battle-manpower-crunch-as-skilled-workers-migrate-to-foreign-shores)

**Pricing disputes and trust**
- [Low, 2018] Customers' lack of vehicle knowledge enables misquoted prices and unnecessary part replacements. Word-of-mouth referral is the main way to pick a mechanic. — [Business 360, 2018](https://www.b360nepal.com/detail/5828/more-than-just-grease-junkies)
- [Medium; India analog] Many Indian garages bill labour as one line (for example Rs 2,000 for a service). Customers push back, and the garage cannot justify the figure. There is "no standard" for labour rates, and the same work may cost Rs 10,000 on a BMW and Rs 4,000 on a Swift. — [Autocar Professional, 13 Nov 2026](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892)

**Udharo (credit) and cash flow (general market, not garage-specific)**
- [Medium] Unsecured trade credit is described as a "systemic crisis" across Nepal's domestic market. Much trade runs on verbal assurances, and "I'll pay when I collect the money" has become a mantra. Some goods and services cannot be sold competitively without credit. Businesses mortgage jewellery or borrow from loan sharks to cover gaps. — [Ratopati English, 18 Aug 2026](https://english.ratopati.com/story/75180/goods-gone-money-not-coming-in-the-economic-risks-posed-by-the-credit-crisis)
- [Medium] There is **no special law or tribunal for private commercial credit**. The Loan Recovery Act covers banks only, disputes go to the slow general Civil Code (sections 474–492), and post-dated cheques are widely used as the recovery tool. A court has clarified that people accused over dishonoured cheques owe 10% annual interest from filing. — [Ratopati English, 18 Aug 2026](https://english.ratopati.com/story/75180/goods-gone-money-not-coming-in-the-economic-risks-posed-by-the-credit-crisis)
- [Low-Medium; association claim] Many of the 12,000 retail shops in an association in the Valley closed because of the credit cycle. — [OnlineKhabar](https://english.onlinekhabar.com/nepali-market-credit-cycle-control.html)
- [Medium, 2023] Without enforceable contracts, unpaid credit leads to bankruptcies. Small sellers rely on verbal trust because formal contracts are too costly. — [Kathmandu Post column, 26 Jan 2023](https://kathmandupost.com/columns/2023/01/26/loosening-the-noose-of-credit)
- [Medium] Banks hold large idle liquidity (excess liquidity Rs 1.56 trillion as of 9 July 2026), yet poorer borrowers cannot access it. — [Kathmandu Post, 19 Jul 2026](https://kathmandupost.com/money/2026/07/19/banks-have-excess-cash-poor-nepalis-can-t-borrow-it)

**VAT/PAN billing obligations**
- [Medium, 2018] VAT is 13%. The general registration threshold was Rs 5 million turnover. IRD also made VAT registration mandatory **regardless of turnover** for sellers of a list of 30+ goods and services, which includes "automobiles", and for firms taking business loans above Rs 1 million a year or importing Rs 10,000+ a year for business. The article does not say whether garages or parts sellers are on the list. — [Kathmandu Post, 22 Jun 2018](https://kathmandupost.com/money/2018/06/22/taxman-to-apply-vat-regardless-of-turnover)
- [Low-Medium; conflicting] 2026 secondary tax guides give registration thresholds of NPR 5 million for goods and NPR 3 million for services and mixed businesses. An older, undated myRepublica piece cites services Rs 1 million and goods Rs 2 million. A garage selling parts plus labour is a "mixed" business, so its threshold is uncertain. — [Kintsugi 2026 guide](https://trykintsugi.com/sales-tax-guides/apac/nepal); [Quaderno](https://quaderno.io/guides/nepal/vat/); contradicted by [myRepublica (older)](https://myrepublica.nagariknetwork.com/news/govt-halves-vat-thresholds-for-service-sector)
- [Medium-High] Mandatory CBMS real-time e-billing now applies to businesses with turnover above **Rs 200 million** (lowered from Rs 250 million by a directive on Baisakh 4, April 2026). Smaller firms are only encouraged to join voluntarily. Tally's product page cites Rs 10 crore, which conflicts. — [Ratopati English](https://english.ratopati.com/story/59617); [ICT Frame](https://ictframe.com/?p=114453); conflicting [Tally help](https://help.tallysolutions.com/?p=191764)

### Inferences
- The strongest evidence-backed pain that MeroGarage does **not yet** address is parts trust and parts sourcing: telling genuine parts from fake ones, and reliable supply for new brands and EVs. Partnr in India built its whole model around this pain (see Q5).
- Udharo tracking is well justified even though garage-specific data is missing. Nepal's credit culture runs on verbal trust, and legal recovery is slow and costly. A tool that makes credit visible (customer acknowledgment, reminders, ageing) gives garages practical leverage that courts do not.
- Almost all independent garages fall far below the Rs 200 million CBMS threshold, so e-billing integration is not a mass-market need. VAT/PAN-correct invoices for VAT-registered garages could still matter. That needs verification (see Gaps).
- Itemised job cards and estimates support trust and pricing discipline: they address both the Nepal "misquoted prices" problem and the India single-line-billing problem.

### Gaps
- No Nepal source quantifies how much udharo garages extend (share of jobs on credit, days outstanding, bad-debt rate). This needs primary interviews.
- No Nepal data was found on garage record keeping, customer retention or repeat-visit rates.
- It is unconfirmed whether automobile workshops or spare-parts sellers are on IRD's "VAT regardless of turnover" list. This needs the current IRD notice.
- It is unconfirmed whether billing software used for VAT invoices must be IRD-approved or registered. I found no source in this pass, so check IRD's electronic billing procedure directly.
- No garage-specific staff-turnover numbers were found.

## 3. What tools do garages use now, and what are the adoption barriers?

### Takeaway
One dedicated Nepali garage product is visible: **GMS Nepal** (SASA Infosys, cloud-only, from Rs 1,000/month). Beyond that, the market has generic khata/billing apps (Karobar, Sajilo Khata), accounting tools (Tally Nepal, Tigg) and Indian or global garage SaaS. No source measures how many garages use paper, Excel, Viber or WhatsApp. QR payments (Fonepay) are now near-universal among merchants. Nepal SME studies consistently name cost, ease of use, support, internet access and skills as the adoption barriers.

### Cited Findings
**Nepal garage-specific software**
- [High; vendor page viewed 30 Nov 2026] **GMS Nepal / Smart Garage Management System** by SASA Infosys (Pepsicola, Kathmandu-32) calls itself the "first complete Nepali software" for garage management. Features: job cards, per-vehicle service history, POS with barcode, inventory with low-stock alerts, invoicing with partial payments, purchasing and returns, daybook, reports, roles (Admin/Staff/Technician) and SMS reminders. It is cloud-based (mobile, tablet, desktop). **No offline mode and no IRD/VAT compliance are mentioned**, and no user count is claimed. — [GMS Nepal](https://gmsnepal.com.sasainfosys.com/)
- [Medium] Smart Garage (Bike Repairs Nepal franchise) plans a customer-facing app. This is a service chain, not back-office software. — [TechLekh](https://techlekh.com/smart-garage-service-nepal)

**Generic Nepali billing, khata and accounting tools**
- [High] Tally e-Billing Nepal Edition is IRD-compliant, with Nepali Miti support through local partners. Tally's "automobile billing" page is GST-based (India). — [Tally Nepal](https://tallysolutions.com/global/?p=164600); [Tally automobile billing](https://tallysolutions.com/billing-software/automobile/)
- [Medium] Odoo has a third-party Nepal CBMS e-billing module (Pokutsoft), listed at USD 118. — [Odoo Apps](https://apps.odoo.com/apps/modules/19.0/l10n_np_cbms_ebilling)
- [Medium] Karobar (Bytecare Technology) is an "all-in-one" business app for Nepali entrepreneurs, free to download with a subscription menu. One reviewer uses it for billing and stock in a small shop, and it has no garage features. — [App Store](https://apps.apple.com/np/app/karobar/id1566107724); [Khalti blog](https://blog.khalti.com/?p=25915)
- [Medium] Sajilo Khata is a free credit-sales (udharo) app. MobileKhaata shows only 100+ downloads. — [Sajilo Khata, App Store](https://apps.apple.com/us/app/sajilo-khata/id6450413597?l=es-MX); [MobileKhaata](https://apps.apple.com/np/app/mobilekhaata/id1585505469)

**Payments and messaging**
- [High] Fonepay QR has more than 2 million merchants across Nepal (May 2026), up from 1.8 million in January 2026. — [Kathmandu Post, 29 May 2026](https://kathmandupost.com/money/2026/05/29/fonepay-integrates-unionpay-into-qr-network-for-foreign-travellers-in-nepal); [Kathmandu Post, 1 Jan 2026](https://kathmandupost.com/money/2026/01/01/fonepay-credit-card-broadens-payment)
- [Medium; India analog] Autorox shares estimates, approvals, before/after photos, invoices and payment links with customers through a **WhatsApp link**. — [Autocar Professional, Nov 2026](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892)

**Adoption barriers (Nepal SME studies)**
- [Medium] Kathmandu Valley SMEs (Ojha, Dongol & Maharjan, 2026): ease of use and technical support predict adoption of digital apps. Cost, data security and privacy concerns, and low awareness are barriers. The authors advise vendors to offer cost-effective products. — [NepJOL, Batuk](https://www.nepjol.info/index.php/batuk/article/view/90038)
- [Medium] Kailali/Kanchanpur (384 SMEs, 2025): poor internet, high cost of digital tools and limited technical expertise. — [NepJOL, NPRC JMR](https://nepjol.info/index.php/nprcjmr/article/view/85866)
- [Medium] A national-scope study of 384 SMEs found limited internet access, high adoption cost, limited skills and inadequate infrastructure. — [Geographical Journal of Nepal](https://nepjol.info/index.php/gjn/article/view/92153/70042)
- [Medium] Nawalparasi (237 SMEs, 2026): the literature catalogues cost, digital ignorance and organisational inertia as barriers. — [NepJOL, JIETM](https://nepjol.info/index.php/jietm/article/download/95286/72183/274422)

**Adoption barriers (India garage-software analog)**
- [Medium-High] Autorox reports that workshops buy the software "but use little of it". Technicians see automation as a threat to their standing on the floor, users resist interface changes (so new app versions roll out to small groups), and workshops refuse floor cameras. Independent garages compete on price, so itemised bills may erode their price advantage. — [Autocar Professional, Nov 2026](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892)

### Inferences
- MeroGarage's offline mode is a real differentiator against GMS Nepal, the only visible local rival, which is cloud-only. It also answers the "poor internet" barrier named in Nepal SME studies.
- Ease of use and local support predict adoption more than features do. Technician resistance (India) suggests designing technician-facing screens as minimal or optional, with the owner as the main user.
- Fonepay QR is near-universal among merchants, so recording QR versus cash versus udharo per job, and matching QR receipts to job cards, fits existing behaviour.
- Customer communication through Viber or WhatsApp links (estimate approval, invoice, reminder) follows the Autorox pattern and avoids SMS costs. Viber's dominance in Nepal is unverified (see Gaps).

### Gaps
- No data was found on the share of Nepali garages using paper, Excel, Tally or apps.
- No Nepal data was found on garage-owner literacy, smartphone ownership or Viber vs WhatsApp usage. The 400-mechanic IJOSH study PDF probably has education data but could not be text-extracted here.
- No user counts were found for GMS Nepal or any other Nepali garage software, and no reviews.
- No other Nepali garage software names surfaced beyond GMS Nepal. Local Facebook-marketed products may exist that web search does not index.

## 4. Willingness to pay; price points of comparable tools

### Takeaway
Observed Nepali price points cluster around **Rs 1,000/month or Rs 2,000–25,000/year**, from simple khata apps up to accounting suites. Many competing ledger apps are free. No direct willingness-to-pay data exists for Nepali garages. Cost is consistently named as a barrier, and India's most scaled garage play (Partnr) monetises through parts margin rather than software fees.

### Cited Findings
- [High] GMS Nepal prices: Starter Demo Rs 0 for 7 days (1 user, 1 customer, 1 vehicle); **Professional Rs 1,000 per 30 days** (10 users, 500 customers, 500 vehicles, no POS or advanced reports); **Enterprise Rs 20,000 per 365 days** (all features). The FAQ says there is no free trial and quotes are custom, which contradicts the free demo. — [GMS Nepal](https://gmsnepal.com.sasainfosys.com/)
- [Low-Medium, 2020] Mero Karobar (Bytecare) offered a 29-day free licence, then **Rs 2,000 per year**. It may not be the same product or price as today's Karobar. — [ICT Frame, 2020](https://ictframe.com/mero-karobar-nepali-digital-khata-app-launched)
- [Medium, 2022] Tigg cloud accounting costs Rs 15,000 per year (standard) and Rs 25,000 per year (professional), aimed at larger firms. — [Kathmandu Post, 27 Jun 2022](https://kathmandupost.com/money/2022/06/27/tigg-cloud-based-accounting-software-making-strides)
- [Medium] Free competitors include Sajilo Khata (free credit-sales app) and Karobar (free download, paid subscription). — [App Store](https://apps.apple.com/us/app/sajilo-khata/id6450413597?l=es-MX); [App Store](https://apps.apple.com/np/app/karobar/id1566107724)
- [Low] Indian garage software listings on IndiaMART run about ₹21,240–40,000 (some lifetime licences), and one cloud product is listed at ₹25,000. These are vendor listings, not verified prices. — [IndiaMART](https://m.indiamart.com/impcat/garage-software.html)
- [Low] A "Smart Workshop" product is listed as "starting at $9 per month". — [TrustRadius](https://www.trustradius.com/products/smart-workshop/reviews)
- [Medium] Nepal SME study: cost discourages subscription, and vendors should offer cost-effective products. — [NepJOL, Batuk 2026](https://www.nepjol.info/index.php/batuk/article/view/90038)

### Inferences
- The local price anchor for a full garage system is about Rs 1,000/month (GMS Nepal). Simple ledger functions are anchored at free. A freemium core (job card, udharo, reminders) with a paid tier near or below Rs 1,000/month is consistent with what the market shows. This is an inference, not WTP evidence.
- Indian precedent (Partnr, GoMechanic Spares, Autorox–Boodmo parts integration) suggests the scalable revenue is in **parts and transactions** (parts ordering, genuine-parts supply, financing) rather than SaaS fees from low-margin garages.

### Gaps
- No survey or interview data was found on what Nepali garage owners will pay monthly.
- No data was found on churn or renewal for Nepali SME apps.
- No current Karobar or Hamro Khata subscription prices were found. "Hamro Khata" did not surface at all.

## 5. India analogs: GoMechanic, Partnr, garage ERPs (what worked, what failed)

### Takeaway
GoMechanic, an asset-light car-service aggregator, collapsed in 2023 over inflated revenue and fictitious or poorly vetted partner garages. It was rescued and claims a recovery via franchised garages plus spares. Partnr (founded 2024) is scaling fast with 40,000–50,000+ two-wheeler mechanics by solving **genuine-parts supply** (2-hour delivery from dark stores), adding credit (BNPL via an NBFC), training and private-label parts. Garage ERPs like Autorox scale slowly (about 1,400 Indian workshops after 10 years) and struggle with low usage after purchase.

### Cited Findings
**GoMechanic**
- [High] In January 2023 the founders of Sequoia-backed GoMechanic admitted "grave errors" in financial reporting and cut about 70% of staff. — [TechCrunch, 17 Jan 2023](https://techcrunch.com/2023/01/17/sequoia-india-backed-gomechanic-faces-severe-trouble); [Business Today](https://businesstoday.in/entrepreneurship/story/we-got-carried-away-how-gomechanic-founders-went-astray-and-70-employees-lost-their-jobs-366963-2023-01-21)
- [Medium-High] An EY review reportedly found that about 60 of its 1,000+ service centres may have violated accounting processes to inflate revenue and divert funds, with fictitious garages and selective payments to some garages. Weak vetting of partner garages widened the gap between advertised and delivered service. Auditors had flagged non-compliance for FY20–FY22. — [Entrepreneur India](https://india.entrepreneur.com/en-in/news-and-trends/gomechanic-the-perils-of-growing-by-all-means/443541); [Inc42](https://inc42.com/?p=378889); [Business Today](https://www.businesstoday.in/amp/entrepreneurship/story/gomechanic-might-stay-afloat-but-its-boom-to-bust-cycle-is-a-cautionary-tale-for-startups-374484-2023-03-23)
- [High] In March 2023 a Lifelong Group-led consortium acquired GoMechanic. Orios Venture Partners reportedly wrote down its whole investment. — [TechCrunch, 28 Mar 2023](https://techcrunch.com/2023/03/28/distressed-indian-startup-gomechanic-acquired-by-lifelong-group-led-consortium)
- [Medium; company-stated] After the acquisition: revenue of Rs 210 crore in FY24 and Rs 85 crore in Q1 FY25, with claimed EBITDA profitability. It runs about 800 garages in 125 cities on a franchise model with its own quality-control staff, and business lines in service, spares and accessories. It targets 2,500 garages, 500 cities and Rs 700 crore by 2027 before an IPO. — [Inc42](https://inc42.com/buzz/gomechanic-claims-ebitda-profitability-in-q1-fy25-clocks-inr-85-cr-revenue); [YourStory, Dec 2024](https://yourstory.com/2024/12/gomechanic-eyes-over-3-fold-biz-growth-to-rs-700-cr)
- [Medium] GoMechanic launched a two-wheeler service division with a ₹100 crore investment plan (headline). — [Autocar Professional](https://www.autocarpro.in/news/gomechanic-launches-two-wheeler-service-division-with-₹100-crore-investment-plan-124868)

**Partnr**
- [Medium-High] Partnr, based in Delhi, was founded in 2024 by Vishal Dubey (founder and CEO). It supplies parts to independent two-wheeler mechanics, catalogued by vehicle model, with critical parts delivered **within 2 hours** from hyperlocal dark stores. It also sells private-label spares, pilots consumer doorstep servicing, runs small-town franchises, and offers training playbooks and mechanic meets. As of Sep 2025: about 40,000 mechanics, 30 cities, about 100 dark stores. — [MotorIndia, 1 Sep 2025](https://www.motorindiaonline.in/partnr-empowers-indias-mechanics-through-a-digital-growth-platform/)
- [Medium] Partnr offers BNPL with an undisclosed NBFC, plus credit and insurance products. It is bootstrapped and plans to raise outside funding. — [YourStory, Oct 2025](https://yourstory.com/2025/10/digitising-local-garages-how-partnr-is-empowering-unorganised-mechanics)
- [Medium] In December 2025 it launched "Partnr Genuine Spares & Lubricants", sold mainly through its app, and claimed more than 50,000 mechanics in 50+ cities. — [Tribune India](https://www.tribuneindia.com/news/business/partnr-launches-mechanic-tested-genuine-spare-parts-for-indian-two-wheelers/); [Autocar Professional](https://www.autocarpro.in/news/partnr-launches-genuine-spare-parts-line-for-indian-two-wheeler-market-130333)
- [Medium] The mechanic pains Partnr cites are counterfeit parts, skill gaps causing fitment errors, fragile supply chains and delays that lose customers, unpredictable prices, thin margins, limited tools and a trust deficit. — [MotorIndia, Sep 2025](https://www.motorindiaonline.in/partnr-empowers-indias-mechanics-through-a-digital-growth-platform/)

**Garage ERPs (Autorox and others)**
- [Medium-High] Autorox (Hyderabad, founded 2015) serves about **1,400 workshops** in India across about 450 pin codes, processing about 100,000 repair orders a month, and operates in 40+ countries (largest base in the Middle East). Features: photos at drop-off, parts from an integrated Boodmo catalogue, estimates in 5–10 minutes, AI fault-to-checklist mapping (claimed 80–85% accurate), and WhatsApp-link sharing. It plans a consumer marketplace that ranks workshops by recorded repairs, and ratings of 4+ are pushed to Google listings. Pricing was not disclosed. — [Autocar Professional, 13 Nov 2026](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892)
- [Medium-High] India car-repair market share (S&P Global Mobility): unorganised garages about 64%, authorised dealers about 32%, organised multi-brand chains about 4%. About 65% of owners move to local garages after the roughly 3-year warranty (Stellantis India CEO). — [Autocar Professional, Nov 2026](https://www.autocarpro.in/feature/can-a-garage-earn-more-by-showing-you-the-bill-135892)
- [Medium] Other Indian tools: AllWheels (cloud software for multi-brand car service centres), RAMP (marketed to two- and three-wheeler workshops, with job cards, estimates and digital inspections), GaragePlug (app), and generic Vyapar and myBillBook garage invoicing. — [Capterra AllWheels](https://www.capterra.com/p/10050140/AllWheels/); [RAMP, App Store](https://apps.apple.com/in/app/ramp-garage-workshop-software/id6478805819); [Vyapar](https://vyaparapp.in/free/invoicing-software/garage)

### Inferences
- **Lesson from GoMechanic:** an aggregator layered over garages fails when garage-level data cannot be trusted and growth outruns verification. If MeroGarage adds a consumer marketplace or garage network, garage onboarding needs verification (real location, real job history), and rankings should rest on recorded jobs, as Autorox plans, not on self-reported claims.
- **Lesson from Partnr:** the pain mechanics pay for is fast, genuine parts, followed by credit for parts. Software is the hook, and parts plus credit are the business. Nepal shows the same pains: grey-market parts said to be twice the formal volume, and slow EV parts.
- **Lesson from Autorox:** after 10 years only about 1,400 workshops, and buyers underuse the software. Pure SaaS to independents is slow, so adoption depends on simplicity, owner-centric value (getting paid, repeat customers) and customer-facing artefacts (WhatsApp estimates and invoices).
- India's 64% unorganised share and post-warranty migration likely mirror Nepal. In Nepal, though, EV warranties and authorised-only EV skills may keep EV owners at dealers longer.

### Gaps
- GoMechanic's FY25 audited financials and its reported 2025 Spinny acquisition were not verified; only low-quality aggregators mention the acquisition.
- Partnr's revenue, GMV, BNPL terms and pricing to mechanics were not found. The YourStory article returned 403.
- Prices for GaragePlug, Mechanic Desk and AutoVista were not found, and there are no Indian independent-garage adoption-rate statistics.
- Outcomes of earlier Indian two-wheeler aggregators (GarageWorks, Gear6) were not checked. [YourStory 2022 on GarageWorks](https://yourstory.com/2022/04/pune-b2c-startup-doorstep-repair-maintenance-two-wheelers-garageworks) and [Inc42 on Gear6](https://inc42.com/flash-feed/gear6-in-raises-seed-funding) exist but were not read.
