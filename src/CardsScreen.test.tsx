// @vitest-environment jsdom
// The "Which cards do you have?" screen, with the real catalogue's cards.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardsScreen } from './components/CardsScreen.tsx';
import { realCards as cards } from './test/realCatalogue.ts';

afterEach(cleanup);

// The screen with its wallet kept in state, as App does.
function Harness({ onSave = () => {} }: { onSave?: () => void }) {
  const [walletIds, setWalletIds] = useState<string[]>([]);
  return (
    <CardsScreen
      cards={cards}
      walletIds={walletIds}
      onChange={setWalletIds}
      onBack={() => {}}
      onCancel={() => {}}
      onSave={onSave}
      canCancel={false}
      saving={false}
      error={null}
    />
  );
}

function open(onSave?: () => void) {
  const user = userEvent.setup();
  render(<Harness onSave={onSave} />);
  return user;
}

const search = () => screen.getByRole('searchbox', { name: 'Search your bank or card' });
const yourCards = () => screen.queryByRole('list', { name: 'Your cards' });
const yourCardNames = () =>
  within(yourCards()!).getAllByRole('listitem').map((row) => row.querySelector('strong')!.textContent);

describe('the card search', () => {
  it('starts with no cards, no results, and Save turned off', () => {
    open();
    expect(screen.getByText('No cards yet. Search below to add one.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Search results' })).toBeNull();
    expect(screen.getByRole('button', { name: /Save setup/ })).toHaveProperty('disabled', true);
  });

  it('shows full card names as you type and adds the one you tap', async () => {
    const onSave = vi.fn();
    const user = open(onSave);
    await user.type(search(), 'ame');

    const results = screen.getByRole('list', { name: 'Search results' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(3);
    expect(within(results).getByText('American Express Platinum Cashback Everyday Credit Card')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' }));
    expect(yourCardNames()).toEqual(['American Express Preferred Rewards Gold Credit Card']);
    expect(within(results).getAllByText('Added')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Save setup/ }));
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('shows whether each card is a credit card, debit card or plan', async () => {
    const user = open();
    await user.type(search(), 'nat');
    expect(screen.getByText('NatWest Reward Credit Card').nextElementSibling!.textContent).toBe('Credit card');
    await user.clear(search());
    await user.type(search(), 'rev plus');
    expect(screen.getByText('Revolut Plus').nextElementSibling!.textContent).toBe('Debit card · plan');
  });

  it('lets you add cards from different banks', async () => {
    const user = open();
    await user.type(search(), 'BA');
    await user.click(screen.getByRole('button', { name: 'Add British Airways American Express Credit Card' }));
    await user.clear(search());
    await user.type(search(), 'natwest credit');
    await user.click(screen.getByRole('button', { name: 'Add NatWest Reward Credit Card' }));

    expect(yourCardNames()).toEqual(['British Airways American Express Credit Card', 'NatWest Reward Credit Card']);
  });

  it('keeps only one Revolut plan, and says when it switches', async () => {
    const user = open();
    await user.type(search(), 'revolut');
    await user.click(screen.getByRole('button', { name: 'Add Revolut Plus' }));
    await user.click(screen.getByRole('button', { name: 'Add Revolut Metal' }));

    expect(yourCardNames()).toEqual(['Revolut Metal']);
    expect(screen.getByRole('status').textContent).toBe('Switched from Revolut Plus to Revolut Metal.');
  });

  it('removes a card with its ✕ button', async () => {
    const user = open();
    await user.type(search(), 'gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    await user.click(screen.getByRole('button', { name: 'Remove American Express Preferred Rewards Gold Credit Card' }));

    expect(yourCards()).toBeNull();
    expect(screen.getByText('No cards yet. Search below to add one.')).toBeTruthy();
  });

  it('says when a card is not supported yet', async () => {
    const user = open();
    await user.type(search(), 'monzo');
    expect(screen.getByText("We don't support that card yet.")).toBeTruthy();
  });
});
