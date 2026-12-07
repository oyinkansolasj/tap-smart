# Tap Smart

**Which of your cards earns the most on this purchase? Know before you pay.**

Tap Smart is a free, installable web app (PWA) that ranks the UK credit and debit cards in your wallet for any shop, valued in what you are actually saving towards: cash, flights, hotels, or plain best value. Pick your goal once, add your cards once, then tap or type a shop and get a ranked answer with a one-line reason in under three seconds.

> Working title in the design doc: *Which Card?*

## Why it exists

UK reward schemes are fragmented and change often. A NatWest Reward credit card pays 1% at supermarkets but 0.25% elsewhere. Revolut's RevPoints earn anywhere from 1 point per £10 to 1 point per £1 depending on plan, then convert to Avios. Nobody can hold this in their head at the till.

Same shop, different winner depending on your goal. £40 at Tesco (illustrative valuations, editable in the app):

| Card | Earned | Cash goal (Avios ~1p) | Flights goal (Avios ~1.5p) |
|---|---|---|---|
| NatWest Reward credit | 1% = £0.40 in Rewards | £0.40 | £0.40 |
| Revolut Metal | 20 RevPoints → 20 Avios | £0.20 | £0.30 |
| Revolut Ultra | 40 RevPoints → 40 Avios | £0.40 | £0.60 |

## Design principles

1. **Two taps to an answer.** The at-the-till moment is the product.
2. **Local-first.** Wallet, goals and history live on your device (IndexedDB). No bank login, no account.
3. **Deterministic and explainable.** A rules engine ranks cards and shows its maths and its source. AI helps curate data; it never picks the card.
4. **Static where possible.** The card-rules catalogue is a versioned JSON file on a CDN, so 100 or 100,000 users cost about the same.
5. **Honest about freshness.** Every rule carries a source link and a last-verified date.

## How ranking works

For each card in your wallet, the engine finds the best matching earn rule for the merchant, applies monthly caps, follows the conversion graph (e.g. RevPoints → Avios) to your goal currency, and subtracts fees:

```
value(card) = min(spend, cap left) × rate × best path value in goal currency − fees
```

Ties break towards credit cards paid in full (Section 75 protection), then fewer warnings. Rates, caps, conversions, valuations and the final ranking are all rule-based. A model that misreads "0.25%" as "2.5%" once would cost a user's trust, so no AI is involved in the arithmetic.

## Where AI is used

| Job | When | Guardrail |
|---|---|---|
| Draft rule changes when an issuer's terms change | Weekly, back office | Output must match the rule JSON Schema; a human approves every pull request; engine regression tests run in CI |
| Tag an unknown shop with a category | On demand, once per shop, cached for everyone | Shown as "best guess"; never overwrites curated entries; user reports override it |
| Plain-English trip planner (later) | Rate-limited | The model asks the engine for numbers; it never calculates rewards itself |

## Architecture

- **On the phone:** static PWA, pure-TypeScript rules engine, IndexedDB, service worker (works offline after first load).
- **Cloudflare edge:** Pages CDN for the app shell and `catalogue.vN.json`; a thin Worker API (KV + D1) for feedback reports and unknown-shop lookups.
- **Back office (weekly):** a terms watcher fetches issuer pages, hashes the text and, on change, an LLM drafts a structured rule diff as a pull request. Merging rebuilds and publishes the catalogue. Links and hashes are stored, not copies of issuers' documents.

Catalogue versions are immutable, so any answer can be traced to the exact data behind it.

## Repository layout

| Path | What it holds |
|---|---|
| `catalogue/` | Card and merchant data, one human-readable file per card product, each rule with a source URL and `last_verified` date |
| `src/` | The PWA and the rules engine |
| `eval/` | Checks of engine output against real receipts and statements |
| `scripts/` | Catalogue build and maintenance scripts |
| `public/` | Static assets and PWA icons |
| `.github/workflows/` | CI |
| `CARD_REWARD_TERMS.md` | Notes on the reward terms the rules are drawn from |

## Getting started

```bash
nvm use          # Node version from .nvmrc
npm install
npm run dev      # local dev server
npm run build    # production build
```

Check `package.json` for the full list of scripts.

## Status

<!-- EDIT: tick what is true today -->

- [x] Rule schema and catalogue structure
- [x] Rules engine with an evaluation set (`eval/`)
- [ ] Onboarding: goal selection and adding cards
- [ ] Till flow: ranked answer with reason, source and verified date
- [ ] Offline support via service worker
- [ ] Weekly terms watcher with AI-drafted rule updates
- [ ] "Didn't earn this" feedback loop
- [ ] Caps, promos and goal planner

## Roadmap

| Phase | Weeks | Focus | Gate |
|---|---|---|---|
| 0 Foundations | 1–2 | Rule schema, engine, ~25 cards, ~500 shops | Engine matches 50 real receipts |
| 1 MVP | 3–6 | Installable PWA, onboarding, till flow, offline | 20 testers, 90% say earnings matched |
| 2 v1 | 7–12 | Terms watcher + AI, feedback loop, caps and promos, shop tagging | Median rule age under 30 days |
| 3 Later | Months 4–6 | Encrypted sync, Open Banking (paid provider), planner chat | n/a |

## Success measures

Median time from open to answer under 3 s. 40% of activated users open it weekly. 90%+ of "did you earn what we said?" checks come back yes. Target of £5+ extra reward per active user per month. Median rule verification age under 30 days.

## Limits and honesty

- Tap Smart is an information tool, not financial advice. Reward rules change; always check the source link shown with each answer.
- Point valuations (e.g. pence per Avios) are subjective defaults. The app shows the valuation used and lets you change it.
- Rewards on credit cards are wiped out by interest if you don't pay in full, so the app asks and demotes credit cards if you don't.
- No affiliate links, no third-party trackers, no bank connection in the MVP.

## Data and attribution

Merchant seed data uses OpenStreetMap brand data (© OpenStreetMap contributors, ODbL). Card rules come from each issuer's published terms and product pages.