// @vitest-environment jsdom
// The "Which card?" screen (where are you paying, how much), with the real catalogue's shops.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinderScreen } from './components/FinderScreen.tsx';
import type { Shop } from './engine/types.ts';
import { realCatalogue } from './test/realCatalogue.ts';

afterEach(cleanup);

const shops = realCatalogue.shops;
const shop = (id: string) => shops.find((s) => s.id === id)!;

function open(recentShops: Shop[] = []) {
  const onFind = vi.fn();
  const user = userEvent.setup();
  render(<FinderScreen shops={shops} recentShops={recentShops} onSetup={() => {}} onFind={onFind} />);
  return { user, onFind };
}

const where = () => screen.getByRole('textbox', { name: 'Where are you paying?' });
const amount = () => screen.getByRole('textbox', { name: 'Amount' });
const category = () => screen.getByRole('combobox', { name: 'Category' }) as HTMLSelectElement;
const findButton = () => screen.getByRole('button', { name: /Find best card/ });
const suggestionNames = () =>
  within(screen.getByRole('list', { name: 'Shops' }))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('span')!.textContent);
const suggestion = (name: string) =>
  within(screen.getByRole('list', { name: 'Shops' }))
    .getAllByRole('listitem')
    .find((item) => item.querySelector('span')!.textContent === name)!;

describe('choosing where you are paying', () => {
  it('suggests catalogue shops as you type, best matches first, with their category', async () => {
    const { user } = open();
    await user.type(where(), 'tes');
    expect(suggestionNames()).toEqual(['Tesco', 'Tesco Petrol Station']);
    expect(suggestion('Tesco Petrol Station').querySelector('small')!.textContent).toBe('Supermarket petrol station');
  });

  it('finds shops by their nicknames', async () => {
    const { user } = open();
    await user.type(where(), 'tube');
    expect(suggestionNames()).toEqual(['Transport for London']);
  });

  it('still offers similar shops when the name typed is exactly one shop', async () => {
    const { user } = open();
    await user.type(where(), 'tesco');
    expect(suggestionNames()).toEqual(['Tesco', 'Tesco Petrol Station']);
  });

  it('picking a shop fills in its category and moves on to the amount', async () => {
    const { user, onFind } = open();
    await user.type(where(), 'tes');
    await user.click(suggestion('Tesco Petrol Station'));

    expect(where()).toHaveProperty('value', 'Tesco Petrol Station');
    expect(category().value).toBe('supermarket_petrol');
    await vi.waitFor(() => expect(document.activeElement).toBe(amount()));
    expect(screen.queryByRole('list', { name: 'Shops' })).toBeNull();

    await user.type(amount(), '42.50');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith({
      label: 'Tesco Petrol Station',
      shopId: 'tesco-petrol',
      category: 'supermarket_petrol',
      amountPence: 4250,
      foreign: false,
    });
  });

  it('treats a shop name or nickname typed in full as that shop', async () => {
    const { user, onFind } = open();
    await user.type(where(), 'TfL');
    await user.type(amount(), '2.80');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Transport for London', shopId: 'tfl', category: 'public_transport' }),
    );
  });

  it('lets you change the category of a shop you picked', async () => {
    const { user, onFind } = open();
    await user.type(where(), 'amazon');
    await user.selectOptions(category(), 'entertainment');
    await user.type(amount(), '10');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ shopId: 'amazon', category: 'entertainment' }));
  });

  it('clears the category it filled in when the name no longer matches that shop', async () => {
    const { user } = open();
    await user.type(where(), 'aldi');
    expect(category().value).toBe('supermarket');
    await user.type(where(), 's cafe');
    expect(category().value).toBe('');
  });

  it('keeps a category you chose yourself when you change the name', async () => {
    const { user } = open();
    await user.selectOptions(category(), 'dining');
    await user.type(where(), 'aldi');
    expect(category().value).toBe('dining');
  });

  it('offers all 13 categories with plain names', () => {
    open();
    const options = within(category()).getAllByRole('option').map((o) => o.textContent);
    expect(options).toHaveLength(14);
    expect(options).toContain('Supermarket petrol station');
    expect(options).toContain('Eating out');
    expect(options).toContain('Something else');
  });
});

describe('a shop we do not know', () => {
  it('asks for a category before it can find a card', async () => {
    const { user, onFind } = open();
    await user.type(where(), "Joe's Café");
    await user.type(amount(), '6.40');
    await user.keyboard('{Escape}');

    expect(screen.getByText("We don't know Joe's Café. Choose a category below.")).toBeTruthy();
    expect(findButton()).toHaveProperty('disabled', true);

    await user.selectOptions(category(), 'dining');
    expect(screen.queryByText(/We don't know/)).toBeNull();
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith({ label: "Joe's Café", category: 'dining', amountPence: 640, foreign: false });
  });

  it('works with just a category and no name', async () => {
    const { user, onFind } = open();
    await user.selectOptions(category(), 'bills_utilities');
    await user.type(amount(), '55');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith({ label: 'Bills and utilities', category: 'bills_utilities', amountPence: 5500, foreign: false });
  });
});

describe('the amount', () => {
  it('reads amounts written in different ways', async () => {
    const { user, onFind } = open();
    await user.selectOptions(category(), 'other');
    await user.type(amount(), '£1,250.99');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ amountPence: 125099 }));
  });

  it('says when it cannot read the amount, and will not go on', async () => {
    const { user } = open();
    await user.selectOptions(category(), 'other');
    await user.type(amount(), '12.5.0');
    expect(screen.getByText('Enter an amount like 12.50')).toBeTruthy();
    expect(amount().getAttribute('aria-invalid')).toBe('true');
    expect(findButton()).toHaveProperty('disabled', true);
  });

  it('will not go on with no amount, or zero', async () => {
    const { user } = open();
    await user.type(where(), 'lidl');
    expect(findButton()).toHaveProperty('disabled', true);
    await user.type(amount(), '0');
    expect(findButton()).toHaveProperty('disabled', true);
  });
});

it('passes on a foreign-currency payment', async () => {
  const { user, onFind } = open();
  await user.type(where(), 'ryanair');
  await user.type(amount(), '89');
  await user.click(screen.getByRole('checkbox', { name: /Paying in a foreign currency/ }));
  await user.click(findButton());
  expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ shopId: 'ryanair', foreign: true }));
});

describe('recent shops', () => {
  it('shows up to three, most recent first, and tapping one picks it', async () => {
    const { user } = open([shop('deliveroo'), shop('tfl'), shop('tesco'), shop('netflix')]);
    const recent = screen.getByText('Recent').parentElement!;
    expect(within(recent).getAllByRole('button').map((b) => b.textContent)).toEqual(['Deliveroo', 'Transport for London', 'Tesco']);

    await user.click(within(recent).getByRole('button', { name: 'Tesco' }));
    expect(where()).toHaveProperty('value', 'Tesco');
    expect(category().value).toBe('supermarket');
  });

  it('is hidden when there are none', () => {
    open();
    expect(screen.queryByText('Recent')).toBeNull();
  });
});
