import { describe, expect, it } from 'vitest';
import { searchCards } from './cardSearch.ts';

const ids = (query: string) => searchCards(query).map((card) => card.id);

describe('searchCards', () => {
  it('finds nothing until something is typed', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });

  it('lists all of a bank’s cards from the first few letters of its name', () => {
    expect(ids('ame')).toEqual(['ba-amex', 'amex-cashback', 'amex-gold']);
    expect(ids('nat')).toEqual(['natwest-credit', 'natwest-account']);
    expect(ids('rev')).toEqual(['revolut-standard', 'revolut-plus', 'revolut-premium', 'revolut-metal', 'revolut-ultra']);
  });

  it('finds cards by nickname', () => {
    expect(ids('amex')).toEqual(['ba-amex', 'amex-cashback', 'amex-gold']);
    expect(ids('BA')).toEqual(['ba-amex']);
    expect(ids('british airways')).toEqual(['ba-amex']);
    expect(ids('nat west')).toEqual(['natwest-credit', 'natwest-account']);
  });

  it('finds a card from part of any word in its name', () => {
    expect(ids('plat')).toEqual(['amex-cashback']);
    expect(ids('gold')).toEqual(['amex-gold']);
    expect(ids('cash')).toEqual(['amex-cashback']);
    expect(ids('rev met')).toEqual(['revolut-metal']);
  });

  it('ignores capitals and punctuation', () => {
    expect(ids('REVOLUT-PLUS')).toEqual(['revolut-plus']);
  });

  it('does not match letters in the middle of a word', () => {
    // "ba" is in "cashback", but the Cashback card should not come up for "ba".
    expect(ids('ba')).toEqual(['ba-amex']);
  });

  it('finds nothing for a card it does not support', () => {
    expect(ids('monzo')).toEqual([]);
    expect(ids('barclaycard')).toEqual([]);
  });
});
