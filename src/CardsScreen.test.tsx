// @vitest-environment jsdom
// Clicks through the Figma setup to the "Which cards do you have?" screen and tests the card search.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App.tsx';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

async function openCardsScreen() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: /Next/ }));
  screen.getByRole('heading', { name: 'Which cards do you have?' });
  return user;
}

const search = () => screen.getByRole('searchbox', { name: 'Search your bank or card' });
const yourCards = () => screen.queryByRole('list', { name: 'Your cards' });
const yourCardNames = () =>
  within(yourCards()!).getAllByRole('listitem').map((row) => row.querySelector('strong')!.textContent);

describe('the card search', () => {
  it('starts with no cards, no results, and Save turned off', async () => {
    await openCardsScreen();
    expect(screen.getByText('No cards yet. Search below to add one.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Search results' })).toBeNull();
    expect(screen.getByRole('button', { name: /Save setup/ })).toHaveProperty('disabled', true);
  });

  it('shows full card names as you type and adds the one you tap', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'ame');

    const results = screen.getByRole('list', { name: 'Search results' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(3);
    expect(within(results).getByText('American Express Platinum Cashback Everyday Credit Card')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' }));
    expect(yourCardNames()).toEqual(['American Express Preferred Rewards Gold Credit Card']);
    expect(within(results).getAllByText('Added')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' })).toBeNull();
    expect(screen.getByRole('button', { name: /Save setup/ })).toHaveProperty('disabled', false);
  });

  it('lets you add cards from different banks', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'BA');
    await user.click(screen.getByRole('button', { name: 'Add British Airways American Express Credit Card' }));
    await user.clear(search());
    await user.type(search(), 'natwest credit');
    await user.click(screen.getByRole('button', { name: 'Add NatWest Reward Credit Card' }));

    expect(yourCardNames()).toEqual(['British Airways American Express Credit Card', 'NatWest Reward Credit Card']);
  });

  it('keeps only one Revolut plan, and says when it switches', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'revolut');
    await user.click(screen.getByRole('button', { name: 'Add Revolut Plus' }));
    await user.click(screen.getByRole('button', { name: 'Add Revolut Metal' }));

    expect(yourCardNames()).toEqual(['Revolut Metal']);
    expect(screen.getByRole('status').textContent).toBe('Switched from Revolut Plus to Revolut Metal.');
  });

  it('removes a card with its ✕ button', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    await user.click(screen.getByRole('button', { name: 'Remove American Express Preferred Rewards Gold Credit Card' }));

    expect(yourCards()).toBeNull();
    expect(screen.getByText('No cards yet. Search below to add one.')).toBeTruthy();
  });

  it('says when a card is not supported yet', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'monzo');
    expect(screen.getByText("We don't support that card yet.")).toBeTruthy();
  });

  it('saves the cards in the same format as before, and shows them when setup is opened again', async () => {
    const user = await openCardsScreen();
    await user.type(search(), 'gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    await user.clear(search());
    await user.type(search(), 'rev ultra');
    await user.click(screen.getByRole('button', { name: 'Add Revolut Ultra' }));
    await user.click(screen.getByRole('button', { name: /Save setup/ }));

    expect(JSON.parse(localStorage.getItem('which-card-setup')!)).toEqual({ goal: 'cash', cards: ['amex-gold'], revolut: 'ultra' });

    cleanup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Setup|setup/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    expect(yourCardNames()).toEqual(['American Express Preferred Rewards Gold Credit Card', 'Revolut Ultra']);
  });
});
