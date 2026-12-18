// The search on the "Which cards do you have?" screen. It searches the catalogue's cards and banks, so
// adding a card file to catalogue/cards (and its bank to catalogue/issuers.json) needs no code change.

import type { Card, CardIssuer, Issuer } from './engine/types.ts';

// A bank from the catalogue. A bank that isn't listed (only possible with an old catalogue file)
// shows its id in a neutral colour rather than breaking the screen.
export function issuerFor(issuers: Issuer[], id: CardIssuer): Issuer {
  return issuers.find((i) => i.id === id) ?? { id, name: id, colour: '#3a4540' };
}

export const cardKind = (card: Card) => (card.type === 'credit' ? 'Credit card' : 'Debit card');

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Cards matching what the user typed. Every typed word must be the start of a word in the card's name,
// bank or aliases, so "ame" finds American Express and "rev met" finds Revolut Metal, but "ba" doesn't
// match the middle of "cashback". Capitals and punctuation are ignored. Results keep the catalogue's order.
export function searchCards(cards: Card[], issuers: Issuer[], query: string): Card[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  return cards.filter((card) => {
    const cardWords = words([card.name, issuerFor(issuers, card.issuer).name, ...(card.aliases ?? [])].join(' '));
    return typed.every((t) => cardWords.some((w) => w.startsWith(t)));
  });
}

// True for plans of one account (e.g. Revolut Standard, Plus, Metal): someone can only be on one at a time.
export const isPlan = (card: Card) => card.plan !== undefined;

// The wallet after adding a card. Adding a plan replaces any other plan from the same bank;
// `replaced` is that plan, so the screen can say "Switched from ... to ...".
export function addToWallet(cards: Card[], walletIds: string[], cardId: string): { walletIds: string[]; replaced?: Card } {
  const card = cards.find((c) => c.id === cardId);
  if (!card || walletIds.includes(cardId)) return { walletIds };
  const replaced = isPlan(card)
    ? cards.find((c) => walletIds.includes(c.id) && isPlan(c) && c.issuer === card.issuer)
    : undefined;
  return { walletIds: [...walletIds.filter((id) => id !== replaced?.id), cardId], replaced };
}
