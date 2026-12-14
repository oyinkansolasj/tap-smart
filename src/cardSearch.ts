// The cards someone can add to their wallet, and the search used on the "Which cards do you have?" screen.
// Names match the catalogue. In step 3 (connecting the real engine) this list should come from catalogue/cards,
// so adding a new card file (e.g. Monzo) makes it searchable with no code change.

export type Bank = 'American Express' | 'NatWest' | 'Revolut';

export interface WalletCard {
  id: string;
  bank: Bank;
  name: string;
  kind: 'Credit card' | 'Debit card';
  // Other words people use for the card, e.g. "BA" or "Amex". The bank name is always searched too.
  nicknames: string[];
  // Set for plans of one account (Revolut): someone can only be on one plan at a time.
  plan?: string;
}

const revolutPlan = (plan: string): WalletCard => ({
  id: `revolut-${plan}`,
  bank: 'Revolut',
  name: `Revolut ${plan[0].toUpperCase()}${plan.slice(1)}`,
  kind: 'Debit card',
  nicknames: ['revolut plan'],
  plan,
});

export const WALLET_CARDS: WalletCard[] = [
  {
    id: 'ba-amex',
    bank: 'American Express',
    name: 'British Airways American Express Credit Card',
    kind: 'Credit card',
    nicknames: ['Amex', 'BA', 'BA Amex', 'Avios'],
  },
  {
    id: 'amex-cashback',
    bank: 'American Express',
    name: 'American Express Platinum Cashback Everyday Credit Card',
    kind: 'Credit card',
    nicknames: ['Amex', 'Amex Cashback'],
  },
  {
    id: 'amex-gold',
    bank: 'American Express',
    name: 'American Express Preferred Rewards Gold Credit Card',
    kind: 'Credit card',
    nicknames: ['Amex', 'Amex Gold'],
  },
  {
    id: 'natwest-credit',
    bank: 'NatWest',
    name: 'NatWest Reward Credit Card',
    kind: 'Credit card',
    nicknames: ['Nat West'],
  },
  {
    id: 'natwest-account',
    bank: 'NatWest',
    name: 'NatWest Reward Current Account',
    kind: 'Debit card',
    nicknames: ['Nat West', 'debit card'],
  },
  ...['standard', 'plus', 'premium', 'metal', 'ultra'].map(revolutPlan),
];

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Cards matching what the user typed. Every typed word must be the start of a word in the card's name,
// bank or nicknames, so "ame" finds American Express and "rev met" finds Revolut Metal, but "ba" doesn't
// match the middle of "cashback". Capitals and punctuation are ignored. Results keep the list's order.
export function searchCards(query: string, cards: WalletCard[] = WALLET_CARDS): WalletCard[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  return cards.filter((card) => {
    const cardWords = words([card.name, card.bank, ...card.nicknames].join(' '));
    return typed.every((t) => cardWords.some((w) => w.startsWith(t)));
  });
}
