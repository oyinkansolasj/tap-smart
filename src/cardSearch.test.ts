// Searches the real catalogue's cards, so a renamed card or a missing alias shows up here.
import { describe, expect, it } from 'vitest';
import { addToWallet, issuerFor, searchCards } from './cardSearch.ts';
import { realCards as cards, realCatalogue } from './test/realCatalogue.ts';

const ids = (query: string) => searchCards(cards, realCatalogue.issuers, query).map((card) => card.id);
const AMEX = ['amex-british-airways', 'amex-platinum-cashback-everyday', 'amex-preferred-rewards-gold'];
const NATWEST = ['natwest-reward-credit', 'natwest-reward-debit'];

describe('searchCards', () => {
  it('finds nothing until something is typed', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });

  it('lists all of a bank’s cards from the first few letters of its name', () => {
    expect(ids('ame')).toEqual(AMEX);
    expect(ids('natw')).toEqual(NATWEST);
    // "nat" is also the start of Nationwide.
    expect(ids('nat')).toEqual(['nationwide-flexaccount', 'nationwide-flexdirect', 'nationwide-flexplus', 'nationwide-member-credit-card', ...NATWEST]);
    expect(ids('rev').sort()).toEqual(['revolut-metal', 'revolut-plus', 'revolut-premium', 'revolut-standard', 'revolut-ultra']);
  });

  it('finds cards by their aliases', () => {
    expect(ids('amex')).toEqual(AMEX);
    // "BA" is also the start of Barclaycard, Barclays and "Bank" (Lloyds Bank, HSBC Bank Account), so those come up too.
    expect(ids('BA')).toEqual([
      'amex-british-airways',
      'barclaycard-avios',
      'barclaycard-avios-plus',
      'barclaycard-rewards',
      'hsbc-current-account',
      'lloyds-classic-current-account',
      'lloyds-club-current-account',
      'lloyds-ultra',
      'lloyds-world-elite',
    ]);
    expect(ids('nat west')).toEqual(NATWEST);
  });

  it('finds a card from the start of any word in its name', () => {
    expect(ids('british airways')).toEqual(['amex-british-airways']);
    // Club Lloyds Platinum and Gold are aliases of the Club Lloyds card.
    expect(ids('plat')).toEqual(['amex-platinum-cashback-everyday', 'lloyds-club-current-account']);
    expect(ids('amex gold')).toEqual(['amex-preferred-rewards-gold']);
    expect(ids('cash')).toEqual(['amex-platinum-cashback-everyday']);
    expect(ids('rev met')).toEqual(['revolut-metal']);
  });

  it('ignores capitals and punctuation', () => {
    expect(ids('REVOLUT-PLUS')).toEqual(['revolut-plus']);
  });

  it('does not match letters in the middle of a word', () => {
    // "ba" is in "cashback", but the Cashback card should not come up for "ba".
    expect(ids('ba')).not.toContain('amex-platinum-cashback-everyday');
  });

  it('finds nothing for a card it does not support', () => {
    expect(ids('tesco')).toEqual([]);
    expect(ids('virgin')).toEqual([]);
  });
});

describe('addToWallet', () => {
  it('adds a card to the end', () => {
    expect(addToWallet(cards, ['natwest-reward-credit'], 'amex-british-airways')).toEqual({
      walletIds: ['natwest-reward-credit', 'amex-british-airways'],
      replaced: undefined,
    });
  });

  it('does not add a card twice, or a card that is not in the catalogue', () => {
    expect(addToWallet(cards, ['revolut-plus'], 'revolut-plus').walletIds).toEqual(['revolut-plus']);
    expect(addToWallet(cards, [], 'monzo-classic').walletIds).toEqual([]);
  });

  it('replaces the other plan from the same bank, and says which', () => {
    const { walletIds, replaced } = addToWallet(cards, ['revolut-plus', 'amex-british-airways'], 'revolut-metal');
    expect(walletIds).toEqual(['amex-british-airways', 'revolut-metal']);
    expect(replaced?.id).toBe('revolut-plus');
  });

  it('keeps cards that are not plans alongside each other', () => {
    expect(addToWallet(cards, ['natwest-reward-credit'], 'natwest-reward-debit').walletIds).toEqual(NATWEST);
  });
});

describe('issuerFor', () => {
  it('gives the bank from the catalogue, or its id in a neutral colour if it is not listed', () => {
    expect(issuerFor(realCatalogue.issuers, 'amex').name).toBe('American Express');
    expect(issuerFor(realCatalogue.issuers, 'unknown-bank')).toEqual({ id: 'unknown-bank', name: 'unknown-bank', colour: '#3a4540' });
  });
});

describe('Batch 1 banks', () => {
  it('finds each new bank by name', () => {
    expect(ids('monzo')).toEqual(['monzo-aura', 'monzo-current-account', 'monzo-flex']);
    expect(ids('starling')).toEqual(['starling-current-account']);
    expect(ids('chase')).toEqual(['chase-credit-card', 'chase-current-account']);
    expect(ids('barclaycard')).toEqual(['barclaycard-avios', 'barclaycard-avios-plus', 'barclaycard-rewards']);
  });

  it('finds Barclaycard as "Barclays", and every Avios card by "avios"', () => {
    expect(ids('barclays')).toEqual(['barclaycard-avios', 'barclaycard-avios-plus', 'barclaycard-rewards']);
    expect(ids('avios')).toEqual(['amex-british-airways', 'barclaycard-avios', 'barclaycard-avios-plus']);
  });
});
