// @vitest-environment jsdom
// The "Which cards do you have?" screen (adding cards), with the real catalogue's cards.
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
  onDone?: () => void;
  onWallet?: (ids: string[]) => void;
  onDates?: (d: Record<string, string>) => void;
  today?: string;
  // Opened from My wallet: no setup step and no Back.
  fromWallet?: boolean;
  onBack?: () => void;
};

function Harness({ onDone = () => {}, onWallet = () => {}, onDates = () => {}, today = TODAY, fromWallet = false, onBack = () => {} }: HarnessProps) {
  const [walletIds, setWalletIds] = useState<string[]>([]);
  const [openedOn, setOpenedOn] = useState<Record<string, string>>({});
  return (
    <CardsScreen
      cards={cards}
      issuers={realCatalogue.issuers}
      walletIds={walletIds}
      onChange={(ids) => {
        setWalletIds(ids);
        onWallet(ids);
      }}
      openedOn={openedOn}
      onOpenedOnChange={(cardId, date) => {
        setOpenedOn((current) => {
          const next = { ...current };
          if (date) next[cardId] = date;
          else delete next[cardId];
          onDates(next);
          return next;
        });
      }}
      today={today}
      step={fromWallet ? undefined : 2}
      onBack={fromWallet ? undefined : onBack}
      onDone={onDone}
      saving={false}
      error={null}
    />
  );
}

function open(props: HarnessProps = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  return user;
}

const search = () => screen.getByRole('searchbox', { name: 'Search your bank or card' });
const done = () => screen.getByRole('button', { name: /Done/ });

describe('the card search', () => {
  it('starts with no cards, no results, and Done turned off', () => {
    open();
    expect(screen.getByText('No cards added yet')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Search results' })).toBeNull();
    expect(done()).toHaveProperty('disabled', true);
  });

  it('only searches: the cards you have are kept on My wallet', () => {
    open();
    expect(screen.queryByRole('list', { name: 'Your cards' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
  });

  it('shows full card names as you type and adds the one you tap', async () => {
    const onDone = vi.fn();
    const onWallet = vi.fn();
    const user = open({ onDone, onWallet });
    await user.type(search(), 'ame');

    const results = screen.getByRole('list', { name: 'Search results' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(3);
    expect(within(results).getByText('American Express Platinum Cashback Everyday Credit Card')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' }));
    expect(onWallet).toHaveBeenLastCalledWith(['amex-preferred-rewards-gold']);
    expect(screen.getByText('Added American Express Preferred Rewards Gold Credit Card.')).toBeTruthy();
    expect(screen.getByText('1 card added')).toBeTruthy();
    expect(within(results).getAllByText('Added')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Add American Express Preferred Rewards Gold Credit Card' })).toBeNull();

    await user.click(done());
    expect(onDone).toHaveBeenCalledOnce();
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
    const onWallet = vi.fn();
    const user = open({ onWallet });
    await user.type(search(), 'BA');
    await user.click(screen.getByRole('button', { name: 'Add British Airways American Express Credit Card' }));
    await user.clear(search());
    await user.type(search(), 'natwest credit');
    await user.click(screen.getByRole('button', { name: 'Add NatWest Reward Credit Card' }));

    expect(onWallet).toHaveBeenLastCalledWith(['amex-british-airways', 'natwest-reward-credit']);
    expect(screen.getByText('2 cards added')).toBeTruthy();
  });

  it('keeps only one Revolut plan, and says when it switches', async () => {
    const onWallet = vi.fn();
    const user = open({ onWallet });
    await user.type(search(), 'revolut');
    await user.click(screen.getByRole('button', { name: 'Add Revolut Plus' }));
    await user.click(screen.getByRole('button', { name: 'Add Revolut Metal' }));

    expect(onWallet).toHaveBeenLastCalledWith(['revolut-metal']);
    expect(screen.getByText('Switched from Revolut Plus to Revolut Metal.')).toBeTruthy();
  });

  it('undoes the card just added', async () => {
    const onWallet = vi.fn();
    const user = open({ onWallet });
    await user.type(search(), 'amex gold');
    await user.click(screen.getByRole('button', { name: /^Add / }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onWallet).toHaveBeenLastCalledWith([]);
    expect(screen.getByText('Removed American Express Preferred Rewards Gold Credit Card.')).toBeTruthy();
    expect(screen.getByText('No cards added yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Add / })).toBeTruthy();
  });

  it('undoing a plan switch brings back the plan it replaced', async () => {
    const onWallet = vi.fn();
    const user = open({ onWallet });
    await user.type(search(), 'revolut');
    await user.click(screen.getByRole('button', { name: 'Add Revolut Plus' }));
    await user.click(screen.getByRole('button', { name: 'Add Revolut Metal' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onWallet).toHaveBeenLastCalledWith(['revolut-plus']);
  });

  it('says when a card is not supported yet', async () => {
    const user = open();
    await user.type(search(), 'metro bank');
    expect(screen.getByText("We don't support that card yet.")).toBeTruthy();
  });

  it('shows the setup step and Back the first time, and neither when opened from My wallet', async () => {
    const onBack = vi.fn();
    const user = open({ onBack });
    expect(screen.getByLabelText('Setup step 2 of 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Back/ }));
    expect(onBack).toHaveBeenCalledOnce();
    cleanup();

    open({ fromWallet: true });
    expect(screen.queryByLabelText('Setup step 2 of 2')).toBeNull();
    expect(screen.queryByRole('button', { name: /Back/ })).toBeNull();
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
    const user = open({ onDates });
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
    const user = open({ onDates, today: '2026-06-15' });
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
    const user = open({ onDates });
    await addCashback(user);
    const question = dateQuestion()!;
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Year' }), 'Earlier');
    expect(within(question).queryByRole('combobox', { name: 'Month' })).toBeNull();
    expect(onDates).toHaveBeenLastCalledWith({ 'amex-platinum-cashback-everyday': '2020-01-01' });
  });
});

describe('privacy', () => {
  it('says that everything stays on the device the first time', () => {
    open();
    expect(screen.getByText(/Everything you enter stays on this device\. Nothing is sent anywhere\./)).toBeTruthy();
  });

  it('has no delete button here (it is on My wallet)', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Delete all my data' })).toBeNull();
  });
});
