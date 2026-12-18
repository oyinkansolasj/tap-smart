// @vitest-environment jsdom
// "Which card?" -> "Best card", driven through the real app with an in-memory IndexedDB and the small
// test catalogue (whose rewards are easy to check by hand).
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.tsx';
import { addCard, db, savePreferences } from '../db/db.ts';
import { miniCatalogue } from '../engine/__fixtures__/mini-catalogue.ts';
import type { Catalogue, Category, Goal, UserCard } from '../engine/types.ts';

const TERMS_URL = 'https://example.com/natwest-terms';

// The mini catalogue, with a terms link on NatWest's supermarket rule so there's a "Terms" link to show.
const catalogue: Catalogue = {
  ...miniCatalogue,
  cards: miniCatalogue.cards.map((card) =>
    card.id !== 'natwest-reward-credit'
      ? card
      : {
          ...card,
          rules: card.rules.map((r) =>
            r.id === 'natwest-credit-supermarket'
              ? { ...r, verification: { status: 'confirmed' as const, sourceUrls: [TERMS_URL], lastVerified: '2026-11-17' } }
              : r,
          ),
        },
  ),
};

const THREE_CARDS: UserCard[] = [{ cardId: 'natwest-reward-debit' }, { cardId: 'revolut-metal' }, { cardId: 'natwest-reward-credit' }];

// Opens the app on "Which card?" with these cards and goal saved. "Money or points" by default,
// so points count at their £ value.
async function openApp(cards: UserCard[] = THREE_CARDS, goal: Goal = { kind: 'max_value' }) {
  for (const card of cards) await addCard(card);
  await savePreferences({ goal, pencePerUnitOverrides: {} });
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Which card?' });
  return user;
}

type Find = { shop?: string; category?: Category; amount: string; foreign?: boolean };

async function findBestCard(user: ReturnType<typeof userEvent.setup>, { shop, category, amount, foreign }: Find) {
  if (shop) await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), shop);
  if (category) await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), category);
  await user.type(screen.getByRole('textbox', { name: 'Amount' }), amount);
  if (foreign) await user.click(screen.getByRole('checkbox', { name: /Paying in a foreign currency/ }));
  await user.click(screen.getByRole('button', { name: /Find best card/ }));
  await screen.findByRole('heading', { name: 'Best card' });
}

// The ranked cards, best first (the top-level items only, not the warnings inside them).
const resultItems = () => [...screen.getByRole('list', { name: 'Your cards, best first' }).children] as HTMLElement[];
const resultNames = () => resultItems().map((li) => li.querySelector('h2')!.textContent);
const value = (item: HTMLElement) => item.querySelector('.reward strong')!.textContent;
const reward = (item: HTMLElement) => item.querySelector('.reward span')!.textContent;
const reason = (item: HTMLElement) => item.querySelector('.result-info p')!.textContent;
const fee = (item: HTMLElement) => item.querySelector('.fee-warning')?.textContent;
const isMarkedBest = (item: HTMLElement) => within(item).queryByText('Best value') !== null;

beforeEach(async () => {
  await db.delete();
  await db.open();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(catalogue))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the ranking', () => {
  it('ranks the cards with the value, reward, reason and a link to the terms', async () => {
    const user = await openApp();
    await findBestCard(user, { shop: 'Tesco', amount: '40' });

    expect(screen.getByText('Tesco').nextElementSibling!.textContent).toBe('£40.00');
    expect(resultNames()).toEqual(['NatWest Reward Credit Card', 'Revolut Metal', 'NatWest Reward Debit Card']);

    const [best, revolut] = resultItems();
    expect(isMarkedBest(best)).toBe(true);
    expect(value(best)).toBe('40p');
    expect(reward(best)).toBe('£0.40 NatWest Rewards');
    expect(reason(best)).toBe('Why: 1% at supermarkets');
    const terms = within(best).getByRole('link', { name: 'Terms' });
    expect(terms.getAttribute('href')).toBe(TERMS_URL);
    expect(terms.getAttribute('target')).toBe('_blank');
    // A rule with no published terms shows no link at all.
    expect(within(revolut).queryByRole('link')).toBeNull();
    // Points show their £ estimate too.
    expect(reward(revolut)).toBe('20 Revolut RevPoints (about 20p)');
    // No made-up card number on the card picture.
    expect(screen.queryByText(/••••/)).toBeNull();
  });

  it('shows warnings, and puts a card the shop does not take last, faded and with no "Paid with this"', async () => {
    const user = await openApp([{ cardId: 'amex-cashback', openedOn: '2026-06-01', spendThisPeriodPence: 500000 }, { cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { shop: 'Corner Shop', amount: '40' });

    expect(resultNames()).toEqual(['NatWest Reward Credit Card', 'Amex Cashback']);
    const amex = resultItems()[1];
    expect(within(within(amex).getByRole('list', { name: 'Warnings' })).getByText('Corner Shop does not accept amex cards.')).toBeTruthy();
    expect(amex.className).toContain('declined');
    expect(isMarkedBest(amex)).toBe(false);
    expect(within(amex).queryByRole('button', { name: 'Paid with this' })).toBeNull();
  });

  it('uses the category when the shop is not listed', async () => {
    const user = await openApp([{ cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { category: 'online_shopping', amount: '40' });

    expect(screen.getByText('Online shopping').nextElementSibling!.textContent).toBe('£40.00');
    expect(reason(resultItems()[0])).toBe('Why: 0.25% everywhere else');
    expect(value(resultItems()[0])).toBe('10p');
  });

  it('uses the name typed for a shop that is not listed', async () => {
    const user = await openApp([{ cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { shop: "Joe's Café", category: 'dining', amount: '6.40' });
    expect(screen.getByText("Joe's Café").nextElementSibling!.textContent).toBe('£6.40');
  });

  it('includes the foreign transaction fee when paying in another currency', async () => {
    const user = await openApp([{ cardId: 'amex-cashback', spendThisPeriodPence: 500000 }, { cardId: 'revolut-metal' }]);
    await findBestCard(user, { category: 'other', amount: '100', foreign: true });

    expect(resultNames()).toEqual(['Revolut Metal', 'Amex Cashback']);
    const [revolut, amex] = resultItems();
    expect(fee(revolut)).toBe('No foreign fee');
    expect(value(amex)).toBe('−£2.49');
    expect(reward(amex)).toBe('£0.50 Amex Cashback');
    expect(fee(amex)).toBe('Foreign fee 2.99%: −£2.99');
  });

  it('does not show the fee line for a UK purchase', async () => {
    const user = await openApp([{ cardId: 'amex-cashback' }]);
    await findBestCard(user, { shop: 'Tesco', amount: '40' });
    expect(fee(resultItems()[0])).toBeUndefined();
  });

  it('marks the card that costs least as Best value abroad, even when it earns 0p', async () => {
    // £1 abroad: Revolut Metal earns nothing (1 point per full £2) but has no fee; Amex loses its 2.99% fee.
    const user = await openApp([{ cardId: 'amex-cashback', spendThisPeriodPence: 500000 }, { cardId: 'revolut-metal' }]);
    await findBestCard(user, { category: 'other', amount: '1', foreign: true });

    const [revolut, amex] = resultItems();
    expect(value(revolut)).toBe('0p');
    expect(isMarkedBest(revolut)).toBe(true);
    expect(isMarkedBest(amex)).toBe(false);
  });

  it('marks no card Best value when the top two are equal', async () => {
    // £1 in the UK: Revolut Metal and NatWest debit both earn 0p.
    const user = await openApp([{ cardId: 'natwest-reward-debit' }, { cardId: 'revolut-metal' }]);
    await findBestCard(user, { shop: 'Tesco', amount: '1' });
    expect(screen.queryByText('Best value')).toBeNull();
  });

  it('values rewards for the saved goal', async () => {
    const user = await openApp([{ cardId: 'revolut-metal' }], { kind: 'cash_only' });
    await findBestCard(user, { shop: 'Tesco', amount: '40' });
    const [revolut] = resultItems();
    expect(value(revolut)).toBe('0p');
    // Points are worth nothing under "Money back", so no "(about ...)" estimate.
    expect(reward(revolut)).toBe('20 Revolut RevPoints');
    expect(isMarkedBest(revolut)).toBe(false);
  });

  it('ranks the cards just saved in My wallet', async () => {
    const user = await openApp([{ cardId: 'natwest-reward-credit' }]);
    await user.click(screen.getByRole('button', { name: /My wallet/ }));
    await user.click(screen.getByRole('button', { name: 'Remove NatWest Reward Credit Card' }));
    await user.click(screen.getByRole('button', { name: '+ Add a card' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search your bank or card' }), 'gold');
    await user.click(screen.getByRole('button', { name: 'Add Amex Gold' }));
    await user.click(screen.getByRole('button', { name: /Done/ }));
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    await screen.findByRole('heading', { name: 'Which card?' });

    await findBestCard(user, { shop: 'Tesco', amount: '40' });
    expect(resultNames()).toEqual(['Amex Gold']);
  });
});

describe('"Paid with this"', () => {
  it('saves the purchase once, and offers the shop as a recent one', async () => {
    const user = await openApp();
    await findBestCard(user, { shop: 'Tesco', amount: '40' });
    await user.click(within(resultItems()[1]).getByRole('button', { name: 'Paid with this' })); // Revolut, not the best

    expect(await within(resultItems()[1]).findByRole('button', { name: 'Saved' })).toBeTruthy();
    // Only one card per purchase, so the same purchase can't be saved twice.
    for (const item of [resultItems()[0], resultItems()[2]]) {
      expect(within(item).getByRole('button', { name: 'Paid with this' })).toHaveProperty('disabled', true);
    }
    const rows = await db.purchases.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      amountPence: 4000,
      shopId: 'tesco',
      category: 'supermarket',
      foreignCurrency: false,
      cardId: 'revolut-metal',
      ruleId: 'revolut-metal-everywhere',
      currencyId: 'revpoints',
      rewardUnits: 20,
      valuePence: 20,
    });
    expect(rows[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // "New payment" goes back to an empty form, with Tesco one tap away.
    await user.click(screen.getByRole('button', { name: /New payment/ }));
    expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveProperty('value', '');
    const recent = (await screen.findByText('Recent')).parentElement!;
    await user.click(within(recent).getByRole('button', { name: 'Tesco' }));
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '10');
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    expect(resultNames()[0]).toBe('NatWest Reward Credit Card');
    // A new purchase can be saved again.
    expect(within(resultItems()[0]).getByRole('button', { name: 'Paid with this' })).toHaveProperty('disabled', false);
  });

  it('saves a purchase at a shop that is not listed with its category and no shop', async () => {
    const user = await openApp([{ cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { category: 'dining', amount: '25' });
    await user.click(screen.getByRole('button', { name: 'Paid with this' }));
    await screen.findByRole('button', { name: 'Saved' });

    const [row] = await db.purchases.toArray();
    expect(row).toMatchObject({ category: 'dining', amountPence: 2500 });
    expect(row.shopId).toBeUndefined();
    await user.click(screen.getByRole('button', { name: /New payment/ }));
    expect(screen.queryByText('Recent')).toBeNull();
  });

  it('says so if the purchase cannot be saved, and lets you try again', async () => {
    const user = await openApp([{ cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { shop: 'Tesco', amount: '40' });

    db.close();
    await user.click(screen.getByRole('button', { name: 'Paid with this' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That purchase could not be saved on this device. Please try again.');
    expect(screen.getByRole('button', { name: 'Paid with this' })).toHaveProperty('disabled', false);
  });
});

describe('intro offers', () => {
  const introNote = (item: HTMLElement) => item.querySelector('.intro-note')?.textContent;

  beforeEach(() => {
    // Only the date is faked, so typing and clicking still work.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('uses the intro rate and says when it ends, for a card opened in the last 12 months', async () => {
    const user = await openApp([{ cardId: 'amex-cashback', openedOn: '2026-03-01' }]);
    await findBestCard(user, { category: 'other', amount: '40' });
    const [amex] = resultItems();
    expect(reason(amex)).toBe('Why: 2% for 12 months, up to £200');
    expect(value(amex)).toBe('80p');
    expect(introNote(amex)).toBe('Intro offer ends in March 2027.');
  });

  it('uses the normal rate, with no note, once the intro offer has ended', async () => {
    const user = await openApp([{ cardId: 'amex-cashback', openedOn: '2025-12-01' }]);
    await findBestCard(user, { category: 'other', amount: '40' });
    const [amex] = resultItems();
    expect(reason(amex)).toBe('Why: 0.5% to £10,000, then 1%');
    expect(introNote(amex)).toBeUndefined();
  });

  it('says how to include the intro offer when the app does not know when you got the card', async () => {
    const user = await openApp([{ cardId: 'amex-cashback' }, { cardId: 'natwest-reward-credit' }]);
    await findBestCard(user, { category: 'other', amount: '40' });
    const amex = resultItems().find((item) => item.getAttribute('aria-label') === 'Amex Cashback')!;
    const natwest = resultItems().find((item) => item.getAttribute('aria-label') === 'NatWest Reward Credit Card')!;
    expect(reason(amex)).toBe('Why: 0.5% to £10,000, then 1%');
    expect(introNote(amex)).toBe('This card has an intro offer. To include it, add when you got the card in "My wallet".');
    expect(introNote(natwest)).toBeUndefined();
  });
});
