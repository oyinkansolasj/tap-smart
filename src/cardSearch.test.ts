// Searches the real catalogue's cards, so a renamed card or a missing alias shows up here.
import { describe, expect, it } from 'vitest';
import { addToWallet, searchCards } from './cardSearch.ts';
import { realCards as cards } from './test/realCatalogue.ts';

const ids = (query: string) => searchCards(cards, query).map((card) => card.id);
const AMEX = ['amex-british-airways', 'amex-platinum-cashback-everyday', 'amex-preferred-rewards-gold'];
const NATWEST = ['natwest-reward-credit', 'natwest-reward-debit'];

describe('searchCards', () => {
  it('finds nothing until something is typed', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });

  it('lists all of a bank’s cards from the first few letters of its name', () => {
    expect(ids('ame')).toEqual(AMEX);
    expect(ids('nat')).toEqual(NATWEST);
    expect(ids('rev').sort()).toEqual(['revolut-metal', 'revolut-plus', 'revolut-premium', 'revolut-standard', 'revolut-ultra']);
  });

  it('finds cards by their aliases', () => {
    expect(ids('amex')).toEqual(AMEX);
    expect(ids('BA')).toEqual(['amex-british-airways']);
    expect(ids('nat west')).toEqual(NATWEST);
  });

  it('finds a card from the start of any word in its name', () => {
    expect(ids('british airways')).toEqual(['amex-british-airways']);
    expect(ids('plat')).toEqual(['amex-platinum-cashback-everyday']);
    expect(ids('gold')).toEqual(['amex-preferred-rewards-gold']);
    expect(ids('cash')).toEqual(['amex-platinum-cashback-everyday']);
    expect(ids('rev met')).toEqual(['revolut-metal']);
  });

  it('ignores capitals and punctuation', () => {
    expect(ids('REVOLUT-PLUS')).toEqual(['revolut-plus']);
  });

  it('does not match letters in the middle of a word', () => {
    // "ba" is in "cashback", but the Cashback card should not come up for "ba".
    expect(ids('ba')).toEqual(['amex-british-airways']);
  });

  it('finds nothing for a card it does not support', () => {
    expect(ids('monzo')).toEqual([]);
    expect(ids('barclaycard')).toEqual([]);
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
