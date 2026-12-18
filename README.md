# Tap Smart

**Which of your cards earns the most on this purchase? Find out before you pay.**

Tap Smart is a free web app (it appears on your phone as **Which card?**) for people in the UK who have more than one bank card. You tell it which cards you have. Then, at the till, you type where you're paying and how much, and it ranks your cards by what each one gives back, with the reason and a link to the bank's terms.

There's no account, no bank login and no tracking. Everything you enter stays on your phone.

<!-- Live link: added once the app is online -->

## Why it exists

UK card rewards are hard to keep in your head. The same £40 at Tesco can earn 80p on one card, 20p on another and nothing on a third. On top of that:

- A card can pay more in some shops than others (for example, 1% at supermarkets but 0.25% elsewhere).
- Some rewards stop at a monthly limit, only start after you've spent a certain amount, or only last for your first few months.
- Some cards charge a fee when you pay in a foreign currency.

Tap Smart does that maths for you, using each bank's published terms.

## What it does

**First time (about a minute)**
1. Pick what you want back: *money back*, *money or points, whichever is worth more*, or *saving up for flights* (Avios).
2. Search for the cards you have and add them. If a card has an introductory offer, it asks roughly when you got the card, so it knows whether the offer still applies. You can leave this blank.
3. Tap **Done**.

**At the till**
1. Type the shop (or choose a category if it isn't listed) and the amount. Tick *foreign currency* if needed.
2. See your cards ranked, best first. The top card shows what it earns, why, any warnings, and links to the terms. The others show what they earn and any warnings, with the details one tap away.
3. Tap **Paid with this** to log the purchase. Logged purchases count towards each card's reward limits, so the app can warn you once a card has reached its limit for the month or year.

**My wallet**
Remove or add cards, change what you want back, update when you got a card, or delete everything the app has saved.

## Banks and cards covered

42 cards and accounts from 16 banks: American Express, Barclaycard, Chase, Halifax, HSBC, John Lewis, Lloyds Bank, M&S Bank, Monzo, Nationwide, NatWest, Revolut, Santander, Starling, Tesco Bank and Virgin Money.

The app knows 30 shops by name (for example Tesco, Sainsbury's, TfL, M&S, John Lewis and Argos). Any other shop can be looked up by choosing its category.

## Keeping the numbers honest

- **It would rather under-promise.** When a bank's terms are unclear, the app uses the lower reward.
- **Every rule has a source.** Each reward rule links to the bank page it came from and records when it was last checked. Terms that have only been seen on third-party sites are marked as not yet confirmed.
- **Loyalty points are left out.** For cards tied to a loyalty scheme (Tesco Clubcard, Nectar), only the extra points the card itself earns are counted, not the points you'd get anyway.
- **No AI picks your card.** The ranking is plain arithmetic from written rules, so the same purchase always gets the same answer.
- **Monthly check-up.** Bank terms change, so the card data is reviewed by hand each month. The catalogue check warns about any rule not verified in the last 30 days.

The research behind the card data is in [CARD_REWARD_TERMS.md](CARD_REWARD_TERMS.md).

## Privacy and security

- **Stays on your device.** Your cards, choices, logged purchases and places are stored in your browser on your device (IndexedDB). There's no server, no account and no analytics.
- **No connections to other sites.** The app is locked so it can only load its own files. It can't send your data to another website.
- **Can't be hidden inside another site.** Other websites can't show the app inside their own pages, and the app can't ask for your camera, microphone or location.
- **Delete everything.** My wallet has a **Delete all my data** button that wipes everything the app saved.
- **Works offline.** After the first visit, the app works with no signal, and it can be added to your home screen.

## Limits

- This is an information tool, not financial advice. 
- Points are valued at about 1p each. When you're saving for flights, Avios are given a 25% boost.
- Credit card rewards are quickly cancelled out by interest if you don't pay the balance in full.
- Some reward conditions can't be checked by the app (for example, "only in months with 15 card payments"). Those are shown as warnings instead.

---

## For developers

### Built with

React 19, TypeScript, Vite and Tailwind, packaged as an installable PWA with `vite-plugin-pwa`. Data is stored in the browser with Dexie (IndexedDB). The catalogue is checked with zod. Tests use Vitest, Testing Library and fake-indexeddb. Linting uses oxlint.

### Getting started

Needs Node 22 (see `.nvmrc`).

```bash
nvm use
npm install
npm run dev            # local server; builds the catalogue first
npm test               # tests (watch mode); npx vitest run for a single run
npm run lint
npm run catalog:check  # check the card data without writing anything
npm run build          # type check, build the catalogue, production build
npm run preview        # serve the production build
```

### How it fits together

| Path | What it holds |
|---|---|
| `catalogue/` | The card data, as JSON written by hand: one file per card in `cards/`, plus `issuers.json` (banks), `currencies.json` (cash, points, Avios and how they convert) and `shops.json` |
| `scripts/` | `load-catalog.ts` checks the data (schema, links between files, shared limits, verification dates); `build-catalog.ts` writes it to `public/catalog.json` |
| `src/engine/` | The ranking engine, pure TypeScript with no UI. `rank.ts` turns a purchase and your cards into a ranked list |
| `src/usage.ts` | Replays logged purchases to work out how much of each card's reward limits you've already used |
| `src/db/` | Everything saved on the device (cards, preferences, purchases, places) |
| `src/components/` | The screens: goal, add cards, My wallet, "Which card?", results |
| `eval/` | Real purchases checked by hand against bank terms; each one is a test against the real catalogue |
| `CARD_REWARD_TERMS.md` | Research notes on each card's terms |

### How the ranking works

For each of your cards, the engine:

1. Finds the reward rule that applies: a specific shop beats a category, which beats "everywhere". Rules can have priorities, introductory periods and dates.
2. Works out the reward: a percentage, points per pound or spend tiers. It applies any monthly or yearly limit, counting what you've already earned from logged purchases. Some banks share one limit between two cards (for example, Chase).
3. Converts points to the reward you're aiming for (for example, RevPoints to Avios) and values them in pence.
4. Takes off any foreign transaction fee.

Cards are then sorted by value. Cards the shop doesn't accept go last. Ties go to cash rewards first.

### Adding or changing a card

1. Edit or add a file in `catalogue/cards/`. Every card needs one rule that applies everywhere (an empty `match`). Each rule needs `sourceUrls` and a `lastVerified` date.
2. Run `npm run catalog:check`.
3. Run the tests. `src/engine/realCatalogue.test.ts` and `eval/` check real cards against expected results.

## Data and attribution

Card terms come from each bank's own product pages and published terms, linked in the data. Bank names and brand colours are used only to identify cards. This project isn't affiliated with any bank.
