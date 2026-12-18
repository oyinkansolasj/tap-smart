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
