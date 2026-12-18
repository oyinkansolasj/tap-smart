// Ranks purchases with the real catalogue, so a mistake in a card file (wrong category, rate or fee)
// shows up as a wrong answer here. Hand-checked against each bank's published terms.
import { describe, expect, it } from 'vitest';
import { realCatalogue } from '../test/realCatalogue.ts';
import { rank } from './rank.ts';
import type { Purchase } from './types.ts';

const cash = { goal: { kind: 'cash_only' as const }, pencePerUnitOverrides: {} };

function values(cardIds: string[], purchase: Purchase) {
  const results = rank({ catalogue: realCatalogue, purchase: { date: '2026-12-15', ...purchase }, userCards: cardIds.map((cardId) => ({ cardId })), preferences: cash });
  return Object.fromEntries(results.map((r) => [r.cardId, r.valuePence]));
}

describe('Batch 1 banks', () => {
  it('Chase pays 2% on groceries in the UK, nothing abroad, and nothing on other spending', () => {
    expect(values(['chase-current-account'], { amountPence: 4000, shopId: 'tesco' })).toEqual({ 'chase-current-account': 80 });
    expect(values(['chase-current-account'], { amountPence: 4000, category: 'supermarket', foreignCurrency: true })).toEqual({ 'chase-current-account': 0 });
    expect(values(['chase-current-account'], { amountPence: 4000, category: 'online_shopping' })).toEqual({ 'chase-current-account': 0 });
  });

  it('caps Chase at £20 cashback on one big purchase', () => {
    expect(values(['chase-credit-card'], { amountPence: 200000, category: 'supermarket' })).toEqual({ 'chase-credit-card': 2000 });
  });

  it('Barclaycard Rewards pays 0.25% everywhere, with no fee abroad', () => {
    expect(values(['barclaycard-rewards'], { amountPence: 10000, category: 'other', foreignCurrency: true })).toEqual({ 'barclaycard-rewards': 25 });
  });

  it('Monzo and Starling earn nothing but cost nothing abroad, so they beat a card with a foreign fee', () => {
    const v = values(['monzo-current-account', 'starling-current-account', 'barclaycard-avios'], { amountPence: 10000, category: 'other', foreignCurrency: true });
    expect(v['monzo-current-account']).toBe(0);
    expect(v['starling-current-account']).toBe(0);
    expect(v['barclaycard-avios']).toBeLessThan(0);
  });

  it('Monzo Aura pays 1% at UK supermarkets and 0.5% everywhere else, petrol included, with no fee abroad', () => {
    expect(values(['monzo-aura'], { amountPence: 10000, shopId: 'tesco' })).toEqual({ 'monzo-aura': 100 });
    expect(values(['monzo-aura'], { amountPence: 10000, category: 'supermarket_petrol' })).toEqual({ 'monzo-aura': 50 });
    expect(values(['monzo-aura'], { amountPence: 10000, category: 'online_shopping' })).toEqual({ 'monzo-aura': 50 });
    expect(values(['monzo-aura'], { amountPence: 10000, category: 'supermarket', foreignCurrency: true })).toEqual({ 'monzo-aura': 50 });
  });

  it('puts both Avios cards at the bottom abroad, because the 2.99% fee outweighs the Avios', () => {
    const results = rank({
      catalogue: realCatalogue,
      purchase: { date: '2026-12-15', amountPence: 10000, category: 'other', foreignCurrency: true },
      userCards: ['barclaycard-avios', 'barclaycard-avios-plus', 'monzo-flex', 'barclaycard-rewards'].map((cardId) => ({ cardId })),
      preferences: cash,
    });
    expect(results.map((r) => r.cardId).slice(-2).sort()).toEqual(['barclaycard-avios', 'barclaycard-avios-plus']);
    for (const r of results.slice(-2)) expect(r.valuePence).toBeLessThan(0);
  });
});

describe('Batch 2 banks', () => {
  function result(cardId: string, purchase: Purchase, openedOn?: string) {
    const [r] = rank({ catalogue: realCatalogue, purchase: { date: '2026-12-15', ...purchase }, userCards: [{ cardId, openedOn }], preferences: cash });
    return r;
  }

  it('Lloyds Ultra pays 1% in its first year and 0.25% after, with no fee abroad', () => {
    expect(result('lloyds-ultra', { amountPence: 10000, category: 'other' }, '2026-06-01').valuePence).toBe(100);
    expect(result('lloyds-ultra', { amountPence: 10000, category: 'other' }, '2025-06-01').valuePence).toBe(25);
    expect(result('lloyds-ultra', { amountPence: 10000, category: 'other', foreignCurrency: true }, '2025-06-01').valuePence).toBe(25);
  });

  it('Santander Rewards pays 3% on travel and dining in the first year, but not on supermarket petrol', () => {
    const year1 = '2026-06-01';
    expect(result('santander-rewards-credit-card', { amountPence: 10000, category: 'fuel' }, year1).valuePence).toBe(300);
    expect(result('santander-rewards-credit-card', { amountPence: 10000, category: 'taxi_rideshare' }, year1).valuePence).toBe(300);
    expect(result('santander-rewards-credit-card', { amountPence: 10000, category: 'supermarket_petrol' }, year1).valuePence).toBe(25);
    expect(result('santander-rewards-credit-card', { amountPence: 10000, category: 'fuel' }, '2025-06-01').valuePence).toBe(25);
  });

  it('warns that pubs and bars may not count as eating out for Santander Rewards, but only on dining', () => {
    const dining = result('santander-rewards-credit-card', { amountPence: 10000, category: 'dining' }, '2026-06-01');
    expect(dining.valuePence).toBe(300);
    expect(dining.warnings).toContain('Pubs, bars and hotel restaurants might not count as eating out for this card, so they may earn 0.25% instead of 3%.');
    expect(result('santander-rewards-credit-card', { amountPence: 10000, category: 'fuel' }, '2026-06-01').warnings).toEqual([]);
  });

  it('caps Santander Edge credit at £10 a month', () => {
    expect(result('santander-edge-credit-card', { amountPence: 50000, category: 'other' }).valuePence).toBe(500);
    expect(result('santander-edge-credit-card', { amountPence: 200000, category: 'other' }).valuePence).toBe(1000);
  });

  it('Nationwide FlexDirect pays 1% up to £5 a month in its first year only', () => {
    expect(result('nationwide-flexdirect', { amountPence: 10000, category: 'other' }, '2026-06-01').valuePence).toBe(100);
    expect(result('nationwide-flexdirect', { amountPence: 100000, category: 'other' }, '2026-06-01').valuePence).toBe(500);
    expect(result('nationwide-flexdirect', { amountPence: 10000, category: 'other' }, '2025-06-01').valuePence).toBe(0);
  });

  it('HSBC Rewards pays 0.2%, which the 2.99% fee wipes out abroad', () => {
    expect(result('hsbc-rewards-credit-card', { amountPence: 10000, category: 'other' }).valuePence).toBe(20);
    expect(result('hsbc-rewards-credit-card', { amountPence: 10000, category: 'other', foreignCurrency: true }).valuePence).toBe(-279);
  });

  it('abroad, the fee-free debit cards beat the ones that charge', () => {
    const ids = ['lloyds-classic-current-account', 'lloyds-club-current-account', 'hsbc-current-account', 'halifax-current-account', 'halifax-reward-current-account', 'nationwide-flexaccount', 'nationwide-flexplus', 'santander-edge-current-account'];
    const results = rank({
      catalogue: realCatalogue,
      purchase: { date: '2026-12-15', amountPence: 10000, category: 'other', foreignCurrency: true },
      userCards: ids.map((cardId) => ({ cardId })),
      preferences: cash,
    });
    const value = Object.fromEntries(results.map((r) => [r.cardId, r.valuePence]));
    expect(value).toEqual({
      'lloyds-club-current-account': 0,
      'halifax-reward-current-account': 0,
      'nationwide-flexplus': 0,
      'santander-edge-current-account': 0,
      'hsbc-current-account': -275,
      'lloyds-classic-current-account': -299,
      'halifax-current-account': -299,
      'nationwide-flexaccount': -299,
    });
    expect(results.slice(0, 4).every((r) => r.valuePence === 0)).toBe(true);
  });

  it('Lloyds World Elite pays 0.5%, and 1% once £15,000 has been spent in the card year', () => {
    expect(result('lloyds-world-elite', { amountPence: 10000, category: 'other' }).valuePence).toBe(50);
    const [after] = rank({
      catalogue: realCatalogue,
      purchase: { date: '2026-12-15', amountPence: 10000, category: 'other' },
      userCards: [{ cardId: 'lloyds-world-elite', spendThisPeriodPence: 1500000 }],
      preferences: cash,
    });
    expect(after.valuePence).toBe(100);
  });
});

describe('Batch 3 shop cards', () => {
  function value(cardId: string, purchase: Purchase, openedOn?: string) {
    const [r] = rank({ catalogue: realCatalogue, purchase: { date: '2026-12-15', ...purchase }, userCards: [{ cardId, openedOn }], preferences: { goal: { kind: 'max_value' }, pencePerUnitOverrides: {} } });
    return r.valuePence;
  }

  it('Tesco cards count only the extra Clubcard points, per whole £4 at Tesco and £8 elsewhere', () => {
    expect(value('tesco-clubcard-credit-card', { amountPence: 4000, shopId: 'tesco' })).toBe(10);
    expect(value('tesco-clubcard-credit-card', { amountPence: 399, shopId: 'tesco' })).toBe(0);
    expect(value('tesco-clubcard-credit-card', { amountPence: 4000, shopId: 'amazon' })).toBe(5);
    expect(value('tesco-clubcard-credit-card', { amountPence: 4000, shopId: 'tesco-petrol' })).toBe(10);
  });

  it('Clubcard Plus has no fee abroad, the standard Clubcard card charges 2.75%', () => {
    expect(value('tesco-clubcard-plus-credit-card', { amountPence: 8000, category: 'other', foreignCurrency: true })).toBe(10);
    expect(value('tesco-clubcard-credit-card', { amountPence: 8000, category: 'other', foreignCurrency: true })).toBe(10 - 220);
  });

  it('John Lewis pays 1.25% at John Lewis and Waitrose, 0.1% elsewhere', () => {
    expect(value('john-lewis-partnership-card', { amountPence: 10000, shopId: 'waitrose' })).toBe(125);
    expect(value('john-lewis-partnership-card', { amountPence: 10000, shopId: 'john-lewis' })).toBe(125);
    expect(value('john-lewis-partnership-card', { amountPence: 10000, shopId: 'tesco' })).toBe(10);
  });

  it('M&S pays 5 points per £1 at both M&S shops for 6 months, then 1', () => {
    expect(value('ms-rewards-credit-card', { amountPence: 10000, shopId: 'marks-and-spencer-food' }, '2026-10-01')).toBe(500);
    expect(value('ms-rewards-credit-card', { amountPence: 10000, shopId: 'marks-and-spencer' }, '2026-01-01')).toBe(100);
    expect(value('ms-rewards-credit-card', { amountPence: 10000, shopId: 'tesco' })).toBe(20);
  });

  it('NatWest Nectar counts only its extra points, and earns nothing in a foreign currency', () => {
    expect(value('natwest-nectar-credit-card', { amountPence: 10000, shopId: 'sainsburys' })).toBe(25);
    expect(value('natwest-nectar-credit-card', { amountPence: 10000, shopId: 'tesco' })).toBe(10);
    expect(value('natwest-nectar-credit-card', { amountPence: 10000, category: 'other', foreignCurrency: true })).toBe(-275);
  });

  it('Virgin Atlantic Reward+ earns twice as many Virgin Points as Reward', () => {
    expect(value('virgin-atlantic-reward', { amountPence: 10000, category: 'other' })).toBe(75);
    expect(value('virgin-atlantic-reward-plus', { amountPence: 10000, category: 'other' })).toBe(150);
  });

  it('Virgin cards earn double when booking directly with Virgin Atlantic or Virgin Holidays', () => {
    expect(value('virgin-atlantic-reward', { amountPence: 10000, shopId: 'virgin-atlantic' })).toBe(150);
    expect(value('virgin-atlantic-reward-plus', { amountPence: 10000, shopId: 'virgin-holidays' })).toBe(300);
  });

  it('NatWest Nectar earns its Sainsbury’s rate at Argos, Habitat and Tu too', () => {
    for (const shopId of ['argos', 'habitat', 'tu']) {
      expect(value('natwest-nectar-credit-card', { amountPence: 10000, shopId })).toBe(25);
    }
  });

  it('M&S Food counts as a supermarket for other cards, but M&S clothing does not', () => {
    expect(value('monzo-aura', { amountPence: 10000, shopId: 'marks-and-spencer-food' })).toBe(100);
    expect(value('monzo-aura', { amountPence: 10000, shopId: 'marks-and-spencer' })).toBe(50);
  });
});
