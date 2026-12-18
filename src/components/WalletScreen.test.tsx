// @vitest-environment jsdom
// "My wallet": the user's cards, what they want back, and their data, with the real catalogue's cards.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalletScreen } from './WalletScreen.tsx';
import { realCards as cards, realCatalogue } from '../test/realCatalogue.ts';
import type { GoalChoice } from '../goals.ts';

afterEach(cleanup);

const TODAY = '2026-12-15';
const GOLD = 'American Express Preferred Rewards Gold Credit Card';
const CASHBACK = 'American Express Platinum Cashback Everyday Credit Card';

type HarnessProps = {
  startIds?: string[];
  goal?: GoalChoice;
  onWallet?: (ids: string[]) => void;
  onDates?: (d: Record<string, string>) => void;
  onChangeGoal?: () => void;
  onAddCard?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  onDeleteAll?: () => Promise<void>;
};

// The screen with its wallet and opening dates kept in state, as App does.
function Harness({
  startIds = ['amex-preferred-rewards-gold', 'amex-platinum-cashback-everyday'],
  goal = 'cash',
  onWallet = () => {},
  onDates = () => {},
  onChangeGoal = () => {},
  onAddCard = () => {},
  onCancel = () => {},
  onSave = () => {},
  onDeleteAll = async () => {},
}: HarnessProps) {
  const [walletIds, setWalletIds] = useState(startIds);
  const [openedOn, setOpenedOn] = useState<Record<string, string>>({});
  return (
    <WalletScreen
      cards={cards}
      issuers={realCatalogue.issuers}
      walletIds={walletIds}
      onChange={(ids) => {
        setWalletIds(ids);
        onWallet(ids);
      }}
      openedOn={openedOn}
      onOpenedOnChange={(cardId, date) => {
        const next = { ...openedOn };
        if (date) next[cardId] = date;
        else delete next[cardId];
        setOpenedOn(next);
        onDates(next);
      }}
      goal={goal}
      today={TODAY}
      onChangeGoal={onChangeGoal}
      onAddCard={onAddCard}
      onCancel={onCancel}
      onSave={onSave}
      saving={false}
      error={null}
      onDeleteAll={onDeleteAll}
    />
  );
}

function open(props: HarnessProps = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  return user;
}

const yourCardNames = () =>
  within(screen.getByRole('list', { name: 'Your cards' }))
    .getAllByRole('listitem')
    .map((row) => row.querySelector('strong')!.textContent);
const save = () => screen.getByRole('button', { name: /Save changes/ });

describe('your cards', () => {
  it('lists your cards in the order you added them', () => {
    open();
    expect(screen.getByRole('heading', { name: 'My wallet' })).toBeTruthy();
    expect(yourCardNames()).toEqual([GOLD, CASHBACK]);
  });

  it('removes a card with its ✕ button', async () => {
    const onWallet = vi.fn();
    const user = open({ onWallet });
    await user.click(screen.getByRole('button', { name: `Remove ${GOLD}` }));
    expect(onWallet).toHaveBeenLastCalledWith(['amex-platinum-cashback-everyday']);
    expect(yourCardNames()).toEqual([CASHBACK]);
    expect(screen.getByText(`Removed ${GOLD}.`)).toBeTruthy();
  });

  it('turns Save off once every card is removed', async () => {
    const user = open({ startIds: ['amex-preferred-rewards-gold'] });
    await user.click(screen.getByRole('button', { name: `Remove ${GOLD}` }));
    expect(screen.getByText('No cards. Add at least one card to save.')).toBeTruthy();
    expect(save()).toHaveProperty('disabled', true);
  });

  it('asks when you got each card with an intro offer, and only those', async () => {
    const onDates = vi.fn();
    const user = open({ onDates });
    expect(screen.getAllByRole('group')).toHaveLength(1);
    const question = screen.getByRole('group', { name: `When did you get the ${CASHBACK}?` });
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Month' }), 'March');
    await user.selectOptions(within(question).getByRole('combobox', { name: 'Year' }), '2026');
    expect(onDates).toHaveBeenLastCalledWith({ 'amex-platinum-cashback-everyday': '2026-03-01' });
  });

  it('opens the search with "+ Add a card"', async () => {
    const onAddCard = vi.fn();
    const user = open({ onAddCard });
    await user.click(screen.getByRole('button', { name: '+ Add a card' }));
    expect(onAddCard).toHaveBeenCalledOnce();
  });

  it('saves with "Save changes", and Cancel leaves without saving', async () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const user = open({ onSave, onCancel });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
    await user.click(save());
    expect(onSave).toHaveBeenCalledOnce();
  });
});

describe('what you want back', () => {
  it('shows your choice, with Change to pick another', async () => {
    const onChangeGoal = vi.fn();
    const user = open({ goal: 'flights', onChangeGoal });
    expect(screen.getByText("I'm saving up for flights")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChangeGoal).toHaveBeenCalledOnce();
  });
});

describe('privacy', () => {
  it('says that everything stays on the device', () => {
    open();
    expect(screen.getByText(/Everything you enter stays on this device\. Nothing is sent anywhere\./)).toBeTruthy();
  });

  it('asks before deleting, and keeping the data deletes nothing', async () => {
    const onDeleteAll = vi.fn(async () => {});
    const user = open({ onDeleteAll });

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
    const user = open({ onDeleteAll });
    await user.click(screen.getByRole('button', { name: 'Delete all my data' }));
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect(onDeleteAll).toHaveBeenCalledOnce();
  });

  it('says so if deleting fails, and lets you try again', async () => {
    const onDeleteAll = vi.fn(async () => {
      throw new Error('blocked');
    });
    const user = open({ onDeleteAll });
    await user.click(screen.getByRole('button', { name: 'Delete all my data' }));
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Your data could not be deleted. Try again.');
    expect(screen.getByRole('button', { name: 'Delete everything' })).toHaveProperty('disabled', false);
  });
});
