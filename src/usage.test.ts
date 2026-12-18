import { describe, expect, it } from 'vitest';
import type { LoggedPurchase } from './db/db.ts';
import { rank } from './engine/rank.ts';
import type { Purchase, UserCard } from './engine/types.ts';
import { realCatalogue } from './test/realCatalogue.ts';
import { periodStart, withUsage } from './usage.ts';

const TODAY = '2026-12-15';
const cash = { goal: { kind: 'cash_only' as const }, pencePerUnitOverrides: {} };

let n = 0;
function logged(cardId: string, amountPence: number, date: string, extra: Partial<LoggedPurchase> = {}): LoggedPurchase {
  n += 1;
  return {
    id: n,
    loggedAt: `${date}T12:00:${String(n % 60).padStart(2, '0')}.000Z`,
    date,
    amountPence,
    category: 'supermarket',
    shopId: 'tesco',
    foreignCurrency: false,
    cardId,
    ruleId: null,
    currencyId: 'cashback',
    rewardUnits: 0,
    valuePence: 0,
    ...extra,
  };
}

function result(userCard: UserCard, purchases: LoggedPurchase[], purchase: Purchase) {
  const [r] = rank({
    catalogue: realCatalogue,
    purchase: { date: TODAY, ...purchase },
    userCards: withUsage(realCatalogue, [userCard], purchases, TODAY),
    preferences: cash,
  });
  return r;
}

const CHASE = { cardId: 'chase-current-account' };
const TESCO_40 = { amountPence: 4000, shopId: 'tesco' };

describe('reward limits from logged purchases', () => {
  it('Chase pays 2% until £20 has been earned this month, then nothing, and says why', () => {
    expect(result(CHASE, [], TESCO_40).valuePence).toBe(80);

    const r = result(CHASE, [logged('chase-current-account', 100000, '2026-12-03')], TESCO_40);
    expect(r.valuePence).toBe(0);
    expect(r.warnings).toContain(
      `You've already reached this card's reward limit for this month (counting purchases logged with "Paid with this"), so this purchase earns less.`,
    );
  });

  it('pays only what is left of the limit on the purchase that reaches it', () => {
    // £900 earned £18, so £2 is left: £100 of this £400 earns 2%.
    const r = result(CHASE, [logged('chase-current-account', 90000, '2026-12-03')], { amountPence: 40000, shopId: 'tesco' });
    expect(r).toMatchObject({ valuePence: 200, capped: true });
  });

  it('a new month starts with the full limit', () => {
    expect(result(CHASE, [logged('chase-current-account', 100000, '2026-11-28')], TESCO_40).valuePence).toBe(80);
  });

  it('counts each logged purchase as the bank did at the time: spend that earned nothing does not use the limit', () => {
    // Amazon earns nothing on Chase, so it uses none of the £20.
    const purchases = [logged('chase-current-account', 100000, '2026-12-02', { shopId: 'amazon', category: 'online_shopping' })];
    expect(result(CHASE, purchases, TESCO_40).valuePence).toBe(80);
  });

  it('only counts purchases paid with that card', () => {
    expect(result(CHASE, [logged('monzo-current-account', 100000, '2026-12-03')], TESCO_40).valuePence).toBe(80);
  });

  it('Chase’s £20 is shared: spending on the credit card uses up the debit card’s limit too', () => {
    expect(result(CHASE, [logged('chase-credit-card', 100000, '2026-12-03')], TESCO_40).valuePence).toBe(0);
    // £10 earned on each card: £20 used between them.
    const both = [logged('chase-credit-card', 50000, '2026-12-03'), logged('chase-current-account', 50000, '2026-12-04')];
    expect(result({ cardId: 'chase-credit-card' }, both, TESCO_40).valuePence).toBe(0);
    // £10 earned on the credit card leaves £10 for the debit card.
    expect(result(CHASE, [logged('chase-credit-card', 50000, '2026-12-03')], { amountPence: 100000, shopId: 'tesco' }).valuePence).toBe(1000);
  });

  it('counts a shared limit even if the other card has since been removed from the wallet', () => {
    // The credit card isn't in the wallet any more, but its logged purchases this month still count.
    expect(result(CHASE, [logged('chase-credit-card', 100000, '2026-12-03')], TESCO_40).valuePence).toBe(0);
  });

  it('ignores purchases logged after the day being ranked', () => {
    expect(result(CHASE, [logged('chase-current-account', 100000, '2026-12-20')], TESCO_40).valuePence).toBe(80);
  });

  it('Santander Edge credit stops at £10 a month', () => {
    const edge = { cardId: 'santander-edge-credit-card' };
    const purchases = [logged('santander-edge-credit-card', 60000, '2026-12-01'), logged('santander-edge-credit-card', 30000, '2026-12-05')];
    // £9 earned so far, so £1 is left.
    expect(result(edge, purchases, { amountPence: 50000, category: 'other' }).valuePence).toBe(100);
  });

  it('still works when a logged shop is no longer in the catalogue', () => {
    const purchases = [logged('chase-current-account', 100000, '2026-12-03', { shopId: 'closed-shop' })];
    expect(result(CHASE, purchases, TESCO_40).valuePence).toBe(0);
  });

  it('leaves cards without limits exactly as they were', () => {
    const monzo = { cardId: 'monzo-current-account' };
    const [same] = withUsage(realCatalogue, [monzo], [logged('monzo-current-account', 5000, '2026-12-01')], TODAY);
    expect(same).toBe(monzo);
  });
});

describe('Lloyds World Elite’s 1% above £15,000 a card year', () => {
  const big = [logged('lloyds-world-elite', 1500000, '2026-06-10', { shopId: undefined, category: 'other' })];

  it('stays at 0.5% when the app does not know when the card year started', () => {
    expect(result({ cardId: 'lloyds-world-elite' }, big, { amountPence: 10000, category: 'other' }).valuePence).toBe(50);
  });

  it('pays 1% once £15,000 has been logged since the card’s anniversary', () => {
    expect(result({ cardId: 'lloyds-world-elite', openedOn: '2025-03-01' }, big, { amountPence: 10000, category: 'other' }).valuePence).toBe(100);
    // Card year started 1 July 2026, after that big purchase, so it doesn't count.
    expect(result({ cardId: 'lloyds-world-elite', openedOn: '2024-07-01' }, big, { amountPence: 10000, category: 'other' }).valuePence).toBe(50);
  });
});

describe('periodStart', () => {
  it('finds the start of each period', () => {
    expect(periodStart('month', '2026-12-15', undefined)).toBe('2026-12-01');
    expect(periodStart('calendar_year', '2026-12-15', undefined)).toBe('2026-01-01');
    expect(periodStart('cardmember_year', '2026-12-15', '2023-03-01')).toBe('2026-03-01');
    expect(periodStart('cardmember_year', '2026-02-15', '2023-03-01')).toBe('2025-03-01');
    expect(periodStart('cardmember_year', '2026-03-01', '2023-03-01')).toBe('2026-03-01');
    expect(periodStart('cardmember_year', '2026-12-15', undefined)).toBeUndefined();
    expect(periodStart('offer_lifetime', '2026-12-15', '2026-01-01')).toBe('2026-01-01');
  });
});
