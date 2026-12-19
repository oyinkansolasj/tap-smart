// @vitest-environment jsdom
// Clicks through the real screens in a simulated browser, with an in-memory IndexedDB and the real catalogue
// served as if it had been downloaded.
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { addCard, db, getPreferences, listCards, listPlaces, listPurchases, rememberOwnPlace, rememberShop, savePreferences } from './db/db.ts';
import { realCatalogue } from './test/realCatalogue.ts';

const serveCatalogue = (body: unknown = realCatalogue, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

beforeEach(async () => {
  await db.delete();
  await db.open();
  localStorage.clear();
  serveCatalogue();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const goalHeading = () => screen.findByRole('heading', { name: 'What do you want back from your cards?' });
const finderHeading = () => screen.findByRole('heading', { name: 'Which card?' });

async function addFromSearch(user: ReturnType<typeof userEvent.setup>, query: string, cardName: string) {
  const search = screen.getByRole('searchbox', { name: 'Search your bank or card' });
  await user.clear(search);
  await user.type(search, query);
  await user.click(screen.getByRole('button', { name: `Add ${cardName}` }));
}

describe('starting the app', () => {
  it('shows setup when no cards are saved yet, with no way to skip it', async () => {
    render(<App />);
    expect(screen.getByRole('status').textContent).toBe('Loading your cards…');
    await goalHeading();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('starts on "Money back"', async () => {
    render(<App />);
    await goalHeading();
    expect(screen.getByRole('radio', { name: /Money back/ }).getAttribute('aria-checked')).toBe('true');
  });

  it('goes straight to "Which card?" when cards are saved', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    render(<App />);
    expect(await finderHeading()).toBeTruthy();
  });

  it('shows recent places saved on the device, skipping shops no longer in the catalogue', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    const at = (day: number) => new Date(`2026-12-0${day}T10:00:00Z`);
    await rememberShop('tesco', at(1));
    await rememberOwnPlace("Joe's Café", 'dining', at(2));
    await rememberShop('a-shop-that-was-removed', at(3));
    await rememberShop('tfl', at(4));
    render(<App />);

    const recent = (await screen.findByText('Recent')).parentElement!;
    expect([...recent.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Transport for London', "Joe's Café", 'Tesco']);
  });

  it('ignores a saved card that is no longer in the catalogue', async () => {
    await addCard({ cardId: 'a-card-that-was-removed' });
    render(<App />);
    expect(await goalHeading()).toBeTruthy();
  });

  it('says which card rules are in use', async () => {
    render(<App />);
    await goalHeading();
    expect(screen.getByRole('contentinfo').textContent).toBe(
      'Rewards estimates are for guidance only. Card rules from 1 Jan 2026 · version test0001',
    );
  });

  it('shows an error if the catalogue cannot be loaded', async () => {
    serveCatalogue({}, 404);
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('HTTP 404');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('shows an error if the catalogue file is damaged', async () => {
    serveCatalogue({ cards: 'nope' });
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('damaged');
  });
});

describe('setup', () => {
  it('saves the goal and cards to the device, then shows "Which card?"', async () => {
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();

    await user.click(screen.getByRole('radio', { name: /Money or points/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await addFromSearch(user, 'nat', 'NatWest Reward Credit Card');
    await addFromSearch(user, 'rev plus', 'Revolut Plus');
    await user.click(screen.getByRole('button', { name: /Done/ }));

    await finderHeading();
    expect((await listCards()).map((c) => c.cardId).sort()).toEqual(['natwest-reward-credit', 'revolut-plus']);
    expect(await getPreferences()).toEqual({ goal: { kind: 'max_value' }, pencePerUnitOverrides: {} });
  });

  it('saves "saving up for flights" as collecting Avios', async () => {
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();

    await user.click(screen.getByRole('radio', { name: /saving up for flights/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await addFromSearch(user, 'BA', 'British Airways American Express Credit Card');
    await user.click(screen.getByRole('button', { name: /Done/ }));

    await finderHeading();
    expect((await getPreferences()).goal).toEqual({ kind: 'collect_currency', targetCurrencyId: 'avios', boostPercent: 25 });
  });

  it('saves when you got a card with an intro offer, shows it next time, and can clear it', async () => {
    const CASHBACK = 'American Express Platinum Cashback Everyday Credit Card';
    const question = () => screen.getByRole('group', { name: `When did you get the ${CASHBACK}?` });
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await addFromSearch(user, 'amex cashback', CASHBACK);
    await user.selectOptions(within(question()).getByRole('combobox', { name: 'Month' }), 'March');
    await user.selectOptions(within(question()).getByRole('combobox', { name: 'Year' }), '2025');
    await user.click(screen.getByRole('button', { name: /Done/ }));

    await finderHeading();
    expect(await listCards()).toEqual([{ cardId: 'amex-platinum-cashback-everyday', openedOn: '2025-03-01' }]);

    // My wallet shows the date; clearing the year and saving removes it.
    await user.click(screen.getByRole('button', { name: /My wallet/ }));
    expect((within(question()).getByRole('combobox', { name: 'Month' }) as HTMLSelectElement).value).toBe('3');
    await user.selectOptions(within(question()).getByRole('combobox', { name: 'Year' }), 'Year');
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    await finderHeading();
    expect(await listCards()).toEqual([{ cardId: 'amex-platinum-cashback-everyday' }]);
  });

  it('goes straight to "Which card?" after adding cards the first time', async () => {
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();
    expect(screen.getByLabelText('Setup step 1 of 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByLabelText('Setup step 2 of 2')).toBeTruthy();
    await addFromSearch(user, 'nat', 'NatWest Reward Credit Card');
    await user.click(screen.getByRole('button', { name: /Done/ }));
    await finderHeading();
    expect(screen.queryByRole('heading', { name: 'My wallet' })).toBeNull();
  });
});

describe('My wallet', () => {
  const walletHeading = () => screen.findByRole('heading', { name: 'My wallet' });

  it('shows the saved cards and goal; adding a card brings you back, and Cancel changes nothing', async () => {
    await addCard({ cardId: 'natwest-reward-credit', openedOn: '2025-03-01' });
    await savePreferences({ goal: { kind: 'max_value' }, pencePerUnitOverrides: { revpoints: 1.5 } });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /My wallet/ }));
    await walletHeading();
    expect(screen.getByText('Money or points, whichever is worth more')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove NatWest Reward Credit Card' })).toBeTruthy();

    // "+ Add a card" opens the search, with no setup step; Done comes back to My wallet.
    await user.click(screen.getByRole('button', { name: '+ Add a card' }));
    expect(screen.queryByLabelText(/Setup step/)).toBeNull();
    await addFromSearch(user, 'gold', 'American Express Preferred Rewards Gold Credit Card');
    await user.click(screen.getByRole('button', { name: /Done/ }));
    await walletHeading();
    expect(screen.getByRole('button', { name: 'Remove American Express Preferred Rewards Gold Credit Card' })).toBeTruthy();

    // Cancel goes back without saving.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await finderHeading();
    expect((await listCards()).map((c) => c.cardId)).toEqual(['natwest-reward-credit']);

    // Opening My wallet again shows the saved cards, not the cancelled change.
    await user.click(screen.getByRole('button', { name: /My wallet/ }));
    expect(screen.queryByRole('button', { name: /Remove American Express/ })).toBeNull();
  });

  it('changes the goal, keeping card details and point values', async () => {
    await addCard({ cardId: 'natwest-reward-credit', openedOn: '2025-03-01' });
    await savePreferences({ goal: { kind: 'max_value' }, pencePerUnitOverrides: { revpoints: 1.5 } });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /My wallet/ }));

    // Cancel on the goal screen puts the old choice back.
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await goalHeading();
    expect(screen.getByRole('radio', { name: /Money or points/ }).getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByRole('radio', { name: /Money back/ }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await walletHeading();
    expect(screen.getByText('Money or points, whichever is worth more')).toBeTruthy();

    // Done keeps it, and Save changes saves it.
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('radio', { name: /Money back/ }));
    await user.click(screen.getByRole('button', { name: /Done/ }));
    await walletHeading();
    expect(screen.getByText('Money back')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    await finderHeading();
    expect(await listCards()).toMatchObject([{ cardId: 'natwest-reward-credit', openedOn: '2025-03-01' }]);
    expect(await getPreferences()).toEqual({ goal: { kind: 'cash_only' }, pencePerUnitOverrides: { revpoints: 1.5 } });
  });

  it('says so if the changes cannot be saved', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /My wallet/ }));

    db.close();
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be saved');
    expect(screen.getByRole('heading', { name: 'My wallet' })).toBeTruthy();
  });
});

describe('setup errors', () => {
  it('says so if the setup cannot be saved', async () => {
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await addFromSearch(user, 'nat', 'NatWest Reward Credit Card');

    db.close();
    await user.click(screen.getByRole('button', { name: /Done/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be saved');
    expect(screen.getByRole('heading', { name: 'Which cards do you have?' })).toBeTruthy();
  });
});

describe('remembering places', () => {
  async function find(user: ReturnType<typeof userEvent.setup>, where: string, amount: string, category?: string) {
    if (where) await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), where);
    if (category) await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), category);
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), amount);
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    await screen.findByRole('heading', { name: 'Best card' });
    await user.click(screen.getByRole('button', { name: /New payment/ }));
    await finderHeading();
  }

  it('remembers a place you typed when you find a card for it, without tapping "Paid with this"', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    await find(user, "Joe's Café", '6.40', 'dining');
    const recent = (await screen.findByText('Recent')).parentElement!;
    expect(within(recent).getByRole('button', { name: "Joe's Café" })).toBeTruthy();
    expect(await listPlaces()).toMatchObject([{ key: 'place:joescafe', name: "Joe's Café", category: 'dining' }]);

    // Next time, typing part of the name suggests it with its category.
    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'jo');
    const shops = screen.getByRole('list', { name: 'Shops' });
    expect(within(shops).getByText('Eating out · Yours')).toBeTruthy();
  });

  it('puts catalogue shops in Recent when you find a card for them', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    await find(user, 'Tesco', '40');
    const recent = (await screen.findByText('Recent')).parentElement!;
    expect(within(recent).getByRole('button', { name: 'Tesco' })).toBeTruthy();
  });

  it('does not remember anything when only a category is chosen', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    await find(user, '', '5', 'dining');
    expect(await listPlaces()).toEqual([]);
    expect(screen.queryByText('Recent')).toBeNull();
  });

  it('forgets a place from the suggestions, on screen and on the device', async () => {
    await addCard({ cardId: 'natwest-reward-credit' });
    await rememberOwnPlace('Amaro', 'dining');
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();
    expect(within(screen.getByText('Recent').parentElement!).getByRole('button', { name: 'Amaro' })).toBeTruthy();

    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'ama');
    await user.click(screen.getByRole('button', { name: 'Forget Amaro' }));
    expect(screen.queryByText('Recent')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Forget Amaro' })).toBeNull();
    await vi.waitFor(async () => expect(await listPlaces()).toEqual([]));
  });
});

describe('reward limits', () => {
  it('counts a purchase logged with "Paid with this" towards the card’s monthly limit', async () => {
    await addCard({ cardId: 'chase-current-account' });
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    // £1,000 at Tesco earns Chase's full £20 for the month.
    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'Tesco');
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '1000');
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    await screen.findByRole('heading', { name: 'Best card' });
    await user.click(screen.getByRole('button', { name: 'Paid with this' }));
    await screen.findByRole('button', { name: /Saved/ });
    await user.click(screen.getByRole('button', { name: /New payment/ }));
    await finderHeading();

    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'Tesco');
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '40');
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    await screen.findByRole('list', { name: 'Your cards, best first' });
    expect(screen.getByText(/You've already reached this card's reward limit for this month/)).toBeTruthy();
  });
});

describe('My savings', () => {
  it('adds up what purchases logged with "Paid with this" earned, and goes back to "Which card?"', async () => {
    await addCard({ cardId: 'chase-current-account' });
    await savePreferences({ goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} });
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    await user.click(screen.getByRole('button', { name: /My savings/ }));
    expect(await screen.findByText(/Nothing here yet/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Back/ }));
    await finderHeading();

    // £40 at Tesco with Chase earns £0.80 back (2%).
    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'Tesco');
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '40');
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    await user.click(await screen.findByRole('button', { name: 'Paid with this' }));
    await screen.findByRole('button', { name: /Saved/ });
    await user.click(screen.getByRole('button', { name: /New payment/ }));
    await finderHeading();

    await user.click(screen.getByRole('button', { name: /My savings/ }));
    await screen.findByRole('heading', { name: 'My savings' });
    expect(screen.getByText('Money back')).toBeTruthy();
    expect(screen.getByText('£0.80')).toBeTruthy();
    expect(screen.getByText('From 1 purchase you logged with “Paid with this”.')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'By card' })).getByText(/Chase Current Account/)).toBeTruthy();
  });
});

describe('add to home screen', () => {
  it('shows the banner on "Which card?" only, not during setup or in My wallet', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    const banner = () => screen.queryByRole('complementary', { name: 'Add to your home screen' });
    const user = userEvent.setup();
    render(<App />);
    await goalHeading();
    expect(banner()).toBeNull();

    cleanup();
    await addCard({ cardId: 'chase-current-account' });
    render(<App />);
    await finderHeading();
    expect(banner()).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /My wallet/ }));
    await screen.findByRole('heading', { name: 'My wallet' });
    expect(banner()).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('deleting all data', () => {
  it('wipes cards, purchases and places from the device and starts setup again', async () => {
    await addCard({ cardId: 'chase-current-account' });
    await rememberOwnPlace("Joe's Café", 'dining');
    const user = userEvent.setup();
    render(<App />);
    await finderHeading();

    // Log a purchase, so there's something of each kind saved.
    await user.type(screen.getByRole('textbox', { name: 'Where are you paying?' }), 'Tesco');
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '40');
    await user.click(screen.getByRole('button', { name: /Find best card/ }));
    await screen.findByRole('heading', { name: 'Best card' });
    await user.click(screen.getByRole('button', { name: 'Paid with this' }));
    await screen.findByRole('button', { name: /Saved/ });
    expect(await listPurchases()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /New payment/ }));
    await finderHeading();
    await user.click(screen.getByRole('button', { name: /My wallet/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete all my data' }));
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));

    await goalHeading();
    expect(await listCards()).toEqual([]);
    expect(await listPurchases()).toEqual([]);
    expect(await listPlaces()).toEqual([]);
  });
});
