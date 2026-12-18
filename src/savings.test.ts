// "My savings" totals: money back adds up across cards, each kind of points stays separate,
// and the total at the top follows the user's goal.
import { describe, expect, it } from 'vitest';
import type { LoggedPurchase } from './db/db.ts';
import { summariseSavings } from './savings.ts';
import { realCatalogue as catalogue } from './test/realCatalogue.ts';

const bought = (cardId: string, currencyId: string, rewardUnits: number): LoggedPurchase => ({
  loggedAt: '2026-12-18T12:00:00.000Z',
  date: '2026-12-18',
  amountPence: 4000,
  category: 'supermarket',
  foreignCurrency: false,
  cardId,
  ruleId: null,
  currencyId,
  rewardUnits,
  valuePence: 0,
});

const purchases = [
  bought('chase-current-account', 'chase-cashback', 0.5),
  bought('natwest-reward-credit', 'natwest-rewards', 0.4),
  bought('revolut-metal', 'revpoints', 20),
  bought('revolut-metal', 'revpoints', 21),
  bought('amex-british-airways', 'avios', 30),
];

describe('summariseSavings', () => {
  it('adds up money back from every card and keeps each kind of points separate', () => {
    const s = summariseSavings(catalogue, purchases, { kind: 'cash_only' });
    expect(s.purchases).toBe(5);
    expect(s.cashPence).toBe(90);
    expect(s.points).toEqual([
      { currencyId: 'revpoints', units: 41, aboutPence: 41 },
      { currencyId: 'avios', units: 30, aboutPence: 30 },
    ]);
  });

  it('totals each card, the one that earned the most first', () => {
    const s = summariseSavings(catalogue, purchases, { kind: 'cash_only' });
    expect(s.cards.map((c) => [c.cardId, c.purchases])).toEqual([
      ['chase-current-account', 1],
      ['revolut-metal', 2],
      ['natwest-reward-credit', 1],
      ['amex-british-airways', 1],
    ]);
    expect(s.cards[1]).toMatchObject({ cashPence: 0, points: [{ currencyId: 'revpoints', units: 41 }] });
  });

  it('shows money back at the top for the money back goal', () => {
    expect(summariseSavings(catalogue, purchases, { kind: 'cash_only' }).headline).toEqual({ kind: 'cash', pence: 90 });
  });

  it('shows money and points as two totals for the money or points goal', () => {
    expect(summariseSavings(catalogue, purchases, { kind: 'max_value' }).headline).toEqual({ kind: 'both' });
  });

  it('shows Avios at the top for flights, with points that can be swapped into Avios kept apart', () => {
    const s = summariseSavings(catalogue, purchases, { kind: 'collect_currency', targetCurrencyId: 'avios' });
    expect(s.headline).toEqual({
      kind: 'collect',
      currencyId: 'avios',
      units: 30,
      canBecome: [{ currencyId: 'revpoints', units: 41, aboutPence: 41 }],
    });
  });

  it('collects Avios when the goal names no points', () => {
    const s = summariseSavings(catalogue, purchases, { kind: 'collect_currency' });
    expect(s.headline).toMatchObject({ kind: 'collect', currencyId: 'avios', units: 30 });
  });

  it('skips purchases that earned nothing or whose reward type is gone, but still counts them for the card', () => {
    const s = summariseSavings(
      catalogue,
      [bought('chase-current-account', 'chase-cashback', 0), bought('revolut-metal', 'gone-points', 50)],
      { kind: 'max_value' },
    );
    expect(s.cashPence).toBe(0);
    expect(s.points).toEqual([]);
    expect(s.cards.map((c) => c.purchases)).toEqual([1, 1]);
  });

  it('is empty with nothing logged', () => {
    const s = summariseSavings(catalogue, [], { kind: 'cash_only' });
    expect(s).toMatchObject({ purchases: 0, cashPence: 0, points: [], cards: [] });
  });
});
