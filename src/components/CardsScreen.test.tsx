// @vitest-environment jsdom
// The "Which cards do you have?" screen, with the real catalogue's cards.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardsScreen } from './CardsScreen.tsx';
import { realCards as cards, realCatalogue } from '../test/realCatalogue.ts';

afterEach(cleanup);

const TODAY = '2026-12-15';
const CASHBACK = 'American Express Platinum Cashback Everyday Credit Card';

// The screen with its wallet and opening dates kept in state, as App does.
type HarnessProps = {
  onSave?: () => void;
  onDates?: (d: Record<string, string>) => void;
  today?: string;
  onDeleteAll?: () => Promise<void>;
};

function Harness({ onSave = () => {}, onDates = () => {}, today = TODAY, onDeleteAll }: HarnessProps) {
  const [walletIds, setWalletIds] = useState<string[]>([]);
  const [openedOn, setOpenedOn] = useState<Record<string, string>>({});
  return (
    <CardsScreen
      cards={cards}
      issuers={realCatalogue.issuers}
      walletIds={walletIds}
      onChange={setWalletIds}
      openedOn={openedOn}
      onOpenedOnChange={(cardId, date) => {
        const next = { ...openedOn };
        if (date) next[cardId] = date;
        else delete next[cardId];
        setOpenedOn(next);
        onDates(next);
      }}
      today={today}
      onBack={() => {}}
      onCancel={() => {}}
      onSave={onSave}
      canCancel={false}
      saving={false}
      error={null}
      onDeleteAll={onDeleteAll}
    />
  );
}

function open(onSave?: () => void, onDates?: (d: Record<string, string>) => void, today?: string) {
  const user = userEvent.setup();
  render(<Harness onSave={onSave} onDates={onDates} today={today} />);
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
    await user.type(search(), 'amex gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    await user.click(screen.getByRole('button', { name: 'Remove American Express Preferred Rewards Gold Credit Card' }));

    expect(yourCards()).toBeNull();
    expect(screen.getByText('No cards yet. Search below to add one.')).toBeTruthy();
  });

  it('says when a card is not supported yet', async () => {
    const user = open();
    await user.type(search(), 'metro bank');
    expect(screen.getByText("We don't support that card yet.")).toBeTruthy();
  });
});

describe('when did you get this card?', () => {
  const dateQuestion = () => screen.queryByRole('group', { name: `When did you get the ${CASHBACK}?` });

  async function addCashback(user: ReturnType<typeof userEvent.setup>) {
    await user.type(search(), 'amex cashback');
    await user.click(screen.getByRole('button', { name: `Add ${CASHBACK}` }));
  }

  it('is only asked for cards with an intro offer', async () => {
    const user = open();
    await user.type(search(), 'amex gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    expect(screen.queryByRole('group')).toBeNull();

    await user.clear(search());
    await addCashback(user);
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(dateQuestion()).toBeTruthy();
  });

  it('saves the 1st of the month once both month and year are picked', async () => {
    const onDates = vi.fn();
    const user = open(undefined, onDates);
    await addCashback(user);
    const question = dateQuestion()!;

    await user.selectOptions(within(question).getByRole('combobox', { name: 'Month' }), 'March');
    expect(onDates).toHaveBeenLastCalledWith({});
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Year' }), '2026');
    expect(onDates).toHaveBeenLastCalledWith({ 'amex-platinum-cashback-everyday': '2026-03-01' });

    // Clearing either one means "not given".
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Year' }), 'Year');
    expect(onDates).toHaveBeenLastCalledWith({});
  });

  it('lists this year and the five before it, then "Earlier"', async () => {
    const user = open();
    await addCashback(user);
    const years = within(dateQuestion()!).getByRole('combobox', { name: 'Year' });
    expect([...(years as HTMLSelectElement).options].map((o) => o.text)).toEqual([
      'Year', '2026', '2025', '2024', '2023', '2022', '2021', 'Earlier',
    ]);
  });

  it('does not allow a month that has not happened yet', async () => {
    const onDates = vi.fn();
    const user = open(undefined, onDates, '2026-06-15');
    await addCashback(user);
    const question = dateQuestion()!;
    const year = () => within(question).getByRole('combobox', { name: 'Year' });
    const month = () => within(question).getByRole('combobox', { name: 'Month' });
    const option = (name: string) => within(month()).getByRole('option', { name }) as HTMLOptionElement;

    await user.selectOptions(year(), '2025');
    await user.selectOptions(month(), 'September');
    expect(onDates).toHaveBeenLastCalledWith({ 'amex-platinum-cashback-everyday': '2025-09-01' });

    // September 2026 hasn't happened yet: switching to 2026 clears the month.
    await user.selectOptions(year(), '2026');
    expect((month() as HTMLSelectElement).value).toBe('');
    expect(onDates).toHaveBeenLastCalledWith({});
    expect(option('June').disabled).toBe(false);
    expect(option('July').disabled).toBe(true);
  });

  it('needs no month for "Earlier"', async () => {
    const onDates = vi.fn();
    const user = open(undefined, onDates);
    await addCashback(user);
    const question = dateQuestion()!;
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Year' }), 'Earlier');
    expect(within(question).queryByRole('combobox', { name: 'Month' })).toBeNull();
    expect(onDates).toHaveBeenLastCalledWith({ 'amex-platinum-cashback-everyday': '2020-01-01' });
  });
});

describe('privacy', () => {
  it('says that everything stays on the device', () => {
    open();
    expect(screen.getByText(/Everything you enter stays on this device\. Nothing is sent anywhere\./)).toBeTruthy();
  });

  it('has no delete button before anything is saved', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Delete all my data' })).toBeNull();
  });

  it('asks before deleting, and keeping the data deletes nothing', async () => {
    const onDeleteAll = vi.fn(async () => {});
    const user = userEvent.setup();
    render(<Harness onDeleteAll={onDeleteAll} />);

    await user.click(screen.getByRole('button', { name: 'Delete all my data' }));
    expect(screen.getByText("Delete your cards, logged purchases and places from this device? This can't be undone.")).toBeTruthy();
    // The safe choice gets the focus.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep my data' }));

    await user.click(screen.getByRole('button', { name: 'Keep my data' }));
    expect(onDeleteAll).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete all my data' })).toBeTruthy();
  });

  it('deletes once confirmed', async () => {
    const onDeleteAll = vi.fn(async () => {});
    const user = userEvent.setup();
    render(<Harness onDeleteAll={onDeleteAll} />);
    await user.click(screen.getByRole('button', { name: 'Delete all my data' }));
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect(onDeleteAll).toHaveBeenCalledOnce();
  });

  it('says so if deleting fails, and lets you try again', async () => {
    const onDeleteAll = vi.fn(async () => {
      throw new Error('blocked');
    });
    const user = userEvent.setup();
    render(<Harness onDeleteAll={onDeleteAll} />);
    await user.click(screen.getByRole('button', { name: 'Delete all my data' }));
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Your data could not be deleted. Try again.');
    expect(screen.getByRole('button', { name: 'Delete everything' })).toHaveProperty('disabled', false);
  });
});
