// @vitest-environment jsdom
// "My savings": the total at the top follows the goal, then what each card earned.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LoggedPurchase } from '../db/db.ts';
import type { Goal } from '../engine/types.ts';
import { realCatalogue as catalogue } from '../test/realCatalogue.ts';
import { SavingsScreen } from './SavingsScreen.tsx';

afterEach(cleanup);

const bought = (cardId: string, currencyId: string, rewardUnits: number): LoggedPurchase => ({
  loggedAt: '2026-12-18T12:00:00.000Z',
  date: '2026-12-18',
  amountPence: 4000,
  category: 'supermarket',
  foreignCurrency: false,
  cardId,
  ruleId: null,
  currencyId,
  rewardUnits,
  valuePence: 0,
});

const cashCards = [
  bought('chase-current-account', 'chase-cashback', 0.5),
  bought('natwest-reward-credit', 'natwest-rewards', 0.4),
];
const withPoints = [
  ...cashCards,
  bought('revolut-metal', 'revpoints', 20),
  bought('revolut-metal', 'revpoints', 21),
  bought('amex-british-airways', 'avios', 30),
];

const show = (purchases: LoggedPurchase[], goal: Goal, onBack = () => {}) =>
  render(<SavingsScreen catalogue={catalogue} purchases={purchases} goal={goal} onBack={onBack} />);
const totals = () => document.querySelector('.savings-totals') as HTMLElement;
const byCard = () => within(screen.getByRole('list', { name: 'By card' })).getAllByRole('listitem');

describe('SavingsScreen', () => {
  it('explains how to start when nothing has been logged', () => {
    show([], { kind: 'cash_only' });
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'By card' })).toBeNull();
  });

  it('money back: shows pounds, with the points cards’ points under “Also earned”', () => {
    show(withPoints, { kind: 'cash_only' });
    expect(screen.getByText('Money back')).toBeTruthy();
    expect(screen.getByText('£0.90')).toBeTruthy();
    expect(screen.getByText('Also earned')).toBeTruthy();
    expect(screen.getByText('41 Revolut RevPoints (worth about £0.41)')).toBeTruthy();
    expect(screen.getByText('From 5 purchases you logged with “Paid with this”.')).toBeTruthy();

    const cards = byCard();
    expect(cards).toHaveLength(4);
    expect(cards[0].textContent).toContain('£0.50 back');
    expect(cards[1].textContent).toContain('Revolut Metal');
    expect(cards[1].textContent).toContain('2 purchases');
    expect(cards[1].textContent).toContain('41 Revolut RevPoints');
  });

  it('money back: says nothing about points when only cash cards were used', () => {
    show(cashCards, { kind: 'cash_only' });
    expect(screen.getByText('£0.90')).toBeTruthy();
    expect(screen.queryByText('Also earned')).toBeNull();
    expect(screen.queryByText(/points/i)).toBeNull();
  });

  it('money or points: shows money back and points as two totals', () => {
    show(withPoints, { kind: 'max_value' });
    expect(screen.getByText('Money back')).toBeTruthy();
    expect(screen.getByText('£0.90')).toBeTruthy();
    expect(within(totals()).getByText('Points')).toBeTruthy();
    expect(within(totals()).getByText('41 Revolut RevPoints')).toBeTruthy();
    expect(screen.queryByText(/worth about/)).toBeNull();
  });

  it('money or points: says there are no points yet', () => {
    show(cashCards, { kind: 'max_value' });
    expect(screen.getByText('None yet')).toBeTruthy();
  });

  it('flights: shows Avios first, points that can become Avios, then the rest', () => {
    show(withPoints, { kind: 'collect_currency', targetCurrencyId: 'avios' });
    const totals = screen.getByText('Can be swapped into Avios').closest('.savings-totals') as HTMLElement;
    expect(within(totals).getByText('30')).toBeTruthy();
    expect(within(totals).getByText('41 Revolut RevPoints')).toBeTruthy();
    expect(within(totals).getByText('Also earned')).toBeTruthy();
    expect(within(totals).getByText('£0.90 money back')).toBeTruthy();
  });

  it('goes back', async () => {
    const onBack = vi.fn();
    show(cashCards, { kind: 'cash_only' }, onBack);
    await userEvent.setup().click(screen.getByRole('button', { name: /Back/ }));
    expect(onBack).toHaveBeenCalled();
  });
});
