// The real catalogue files (catalogue/*.json), for tests of screens that show real cards.
// They are read as they are, without the build script's checks: `npm run catalog:check` and
// scripts/load-catalog.test.ts cover those. Uses Vite's JSON imports, so it also works in the app's type check.

import currencies from '../../catalogue/currencies.json';
import issuers from '../../catalogue/issuers.json';
import shops from '../../catalogue/shops.json';
import type { Card, Catalogue, Issuer, RewardCurrency, Shop } from '../engine/types.ts';

const cardFiles = import.meta.glob<Card>('../../catalogue/cards/*.json', { eager: true, import: 'default' });

// Sorted by id, the same order the build script writes them in.
export const realCards: Card[] = Object.values(cardFiles).sort((a, b) => a.id.localeCompare(b.id));

export const realCatalogue: Catalogue = {
  builtOn: '2026-01-01',
  version: 'test0001',
  issuers: issuers as Issuer[],
  currencies: currencies as RewardCurrency[],
  cards: realCards,
  shops: shops as unknown as Shop[],
};
