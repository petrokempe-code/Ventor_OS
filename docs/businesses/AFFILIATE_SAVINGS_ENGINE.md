# Affiliate Savings Engine — Business Module Specification

**Parent platform:** VENTURE OS  
**Module:** affiliate-savings-engine  
**Market:** Germany (DE)  
**Initial budget assumption:** €0 cash spend; founder time and free-tier infrastructure only  
**Status:** MVP implemented and CI-verified on the feature branch; public launch blocked pending legal review, partner acceptance, verified offer data, and production configuration  
**Created:** 2026-12-27  
**Implementation status updated:** 2026-12-28

## 1. Executive decision

Build a German-language, search-led consumer savings portal that earns affiliate commissions from verified partner referrals. Retain the reference creative's structure (problem-led landing pages, clear offers, visible payout economics), but replace US-only products and exaggerated earnings claims with German partner offers and transparent conditions.

The business does not promise users a bonus or the operator a particular income. It publishes useful comparisons and guides, clearly labels commercial links, and earns only when a partner records and approves a qualifying action.

## 2. Initial wedge and sequencing

Start with **household cost reduction**, not credit or investment recommendations.

1. Electricity and gas comparison — strongest initial commercial fit. Public partner pages currently advertise €20 net per qualifying lead (CHECK24) and €20 net per confirmed contract (Verivox direct programme; exact attribution and approval terms differ).
2. Broadband / DSL — adjacent intent, with publicly listed commissions varying by provider and programme.
3. Mobile tariffs — adjacent intent and useful cross-sell.
4. Cashback and shopping rewards — add only after a partner programme has been approved and terms are confirmed.
5. Banking and insurance — later phase only, with compliance review and precise eligibility disclosures. No personalized financial, credit, or insurance advice.

All commission amounts are public examples observed on 2026-12-27, not guaranteed rates. The partner dashboard, contract, tracking rules, cancellation rules, and approval status govern actual remuneration. Re-check before publication.

## 3. Target audience and value proposition

**Audience:** German households and consumers actively searching for ways to reduce recurring bills.

**Promise:** “Finde nachvollziehbare Möglichkeiten, deine laufenden Kosten zu senken — transparent erklärt, ohne unrealistische Sparversprechen.”

Every page must explain what the offer does; who may benefit and who may not; eligibility and contract conditions; recurring costs, contract term, cancellation period, and relevant caveats; how the portal is remunerated; date last checked and the primary source.

Do not state a guaranteed saving unless it is calculated from verified, user-provided inputs and clearly labelled as an estimate.

## 4. MVP pages

- / — editorial home: current savings topics and methodology.
- /stromvergleich — electricity comparison guide and partner CTA.
- /gasvergleich — gas comparison guide and partner CTA.
- /dsl-vergleich — broadband comparison guide and partner CTA.
- /mobilfunk-vergleich — mobile plan comparison guide and partner CTA.
- /partnerhinweis — how affiliate links work and how the portal is funded.
- /methodik — ranking, comparison, update, and source methodology.
- /impressum, /datenschutz, /kontakt — publication prerequisites; no public launch until complete and reviewed.

Each comparison page uses a repeatable structure: problem → decision checklist → comparison factors → transparent limitations → partner CTA → FAQ → source/update notes.

## 5. Revenue model and unit economics

Revenue = qualified, approved actions × actual net commission.

Illustrative scenarios only (not forecasts):
- 10 approved leads × €20 = €200 net commission.
- 50 approved leads × €20 = €1,000 net commission.
- 250 approved leads × €20 = €5,000 net commission.

These calculations exclude taxes, operating costs, rejected or cancelled leads, attribution loss, and payout thresholds. They do not imply that the traffic or conversion volume is attainable.

Core metrics: organic impressions and clicks; landing-page sessions; partner CTA click-through rate; partner-reported leads/sales; approval and cancellation rate; approved commission per 1,000 sessions; content freshness and source coverage.

Do not optimize for raw clicks at the expense of consumer usefulness or partner rules.

## 6. Acquisition strategy (zero paid budget)

- Search-first content targeting high-intent German queries, starting with specific regional and household-cost questions.
- Short-form educational clips repurposed from the comparison guides; no fabricated testimonials or payout screenshots.
- Internal links between related utility pages.
- A simple email newsletter only after lawful consent and a functioning unsubscribe process.
- No unsolicited bulk email, misleading social posts, fake scarcity, or paid traffic until unit economics and programme rules are known.

## 7. Partner onboarding

Candidate programmes identified for evaluation:
- CHECK24 Partnerprogramm: https://www.check24-partnerprogramm.de/information/
- CHECK24 public commission overview: https://www.check24-partnerprogramm.de/provisionen/
- Verivox Partnerprogramm: https://www.verivox.de/partnerprogramm/
- Tarifcheck public commission overview: https://www.tarifcheck-partnerprogramm.de/provisionen/

Before using any offer, record programme approval, permitted traffic sources, exact commission, event definition, attribution window, validation period, cancellation rules, brand bidding restrictions, required disclosures, and current terms. Do not scrape or reproduce partner tariff data unless the licence permits it. Use official widgets, APIs, or links supplied by the programme.

## 8. Legal and trust requirements (Germany)

This specification is not legal advice. Before public operation, obtain appropriate review of commercial registration and tax obligations for the actual operating setup; provider identification / Impressum and contact details; GDPR-compliant privacy notice and lawful basis for analytics; consent management before non-essential cookies or tracking; clear advertising / affiliate disclosure adjacent to commercial links; competition and consumer-protection rules, including substantiation of savings claims; and applicable sector-specific requirements if later adding insurance, credit, or financial products.

No pre-ticked consent, dark patterns, fake reviews, fabricated rankings, or misleading “free money” claims.

## 9. Technical design

Keep the module isolated within VENTURE OS. Suggested boundaries:
- offers: curated partner offer metadata and review status;
- pages: editorial landing-page content and publication state;
- disclosures: reusable commercial disclosure components;
- click-events: minimal first-party outbound click measurement, only after privacy review;
- sources: source URL, checked date, reviewer, and evidence notes;
- metrics: imported partner reports; no invented conversions or earnings.

Implemented on the current feature branch: German electricity, gas, and DSL guide pages; browser-local savings calculator; admin programme/offer management with pending/inactive safe defaults; public offer feed that fails closed; outbound click redirect with minimal event fields; revenue dashboard based only on database-confirmed values; and a two-phase conversion import with read-only preview, actor-bound five-minute HMAC token, explicit commit confirmation, transaction handling, and database replay protection. Automated CI includes PostgreSQL integration tests.\n\nNot yet implemented: mobile tariff guide, dedicated partner disclosure/methodology/legal pages, partner-specific report adapters, and production deployment/configuration. Do not store sensitive financial or identity data. Never collect bank credentials, credit applications, or insurance health data.

## 10. Release gates

The code-level MVP is implemented, but public launch is blocked until all of the following are complete:
1. partner programme acceptance is confirmed for the chosen domain and traffic sources;
2. all live links and conditions are checked;
3. Impressum, privacy, cookie/analytics, and affiliate disclosures are reviewed;
4. every savings statement has a source or transparent calculation;
5. mobile accessibility, link integrity, SEO metadata, and performance are tested;
6. CI tests pass and a human reviews the production release.

## 11. First 30-day execution plan

- Days 1–3: choose brand/domain, define editorial policy, submit partner applications.
- Days 4–7: build the reusable page template and legal/trust pages (launch remains blocked pending review).
- Days 8–14: publish four high-quality utility guides with dated sources.
- Days 15–21: create short-form educational content and internal links; inspect Search Console once available.
- Days 22–30: review actual search impressions, partner clicks, approved actions, and content quality; expand only the best-performing intent cluster.

## 12. Explicit non-goals

- No guaranteed income or “passive income” claim.
- No paid ads at launch.
- No US-only offers such as Chime or SoFi for the German audience.
- No fabricated payout amounts, reviews, comparisons, savings, or partner approvals.
- No automatic publication of unreviewed financial/insurance content.
- No production deployment, database migration, partner application, or external account change is authorized by this specification.\n- No revenue or successful partner attribution is claimed until real approved conversion data exists.