// @vitest-environment jsdom
// The "Which card?" screen (where are you paying, how much), with the real catalogue's shops.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinderScreen, type OwnPlace, type RecentPlace } from './FinderScreen.tsx';
import { realCatalogue } from '../test/realCatalogue.ts';

afterEach(cleanup);

const shops = realCatalogue.shops;
const shop = (id: string) => shops.find((s) => s.id === id)!;

function open({ recent = [], ownPlaces = [] }: { recent?: RecentPlace[]; ownPlaces?: OwnPlace[] } = {}) {
  const onFind = vi.fn();
  const onForget = vi.fn();
  const user = userEvent.setup();
  render(
    <FinderScreen shops={shops} ownPlaces={ownPlaces} recent={recent} onForget={onForget} onOpenWallet={() => {}} onOpenSavings={() => {}} onFind={onFind} />,
  );
  return { user, onFind, onForget };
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
    .find((item) => item.querySelector('span')!.textContent === name)!
    .querySelector('button')!;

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
    expect(onFind).toHaveBeenCalledWith({ label: "Joe's Café", placeName: "Joe's Café", category: 'dining', amountPence: 640, foreign: false });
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

  it('says when the amount is over £1,000,000', async () => {
    const { user } = open();
    await user.selectOptions(category(), 'other');
    await user.type(amount(), '2000000');
    expect(screen.getByText('Enter an amount up to £1,000,000')).toBeTruthy();
    expect(findButton()).toHaveProperty('disabled', true);
  });

  it('limits how much can be typed', () => {
    open();
    expect(screen.getByRole('textbox', { name: 'Where are you paying?' }).getAttribute('maxlength')).toBe('60');
    expect(amount().getAttribute('maxlength')).toBe('15');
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
    const { user } = open({ recent: [shop('deliveroo'), shop('tfl'), shop('tesco'), shop('netflix')].map((s) => ({ shop: s })) });
    const recent = screen.getByText('Recent').parentElement!;
    expect(within(recent).getAllByRole('button').map((b) => b.textContent)).toEqual(['Deliveroo', 'Transport for London', 'Tesco']);

    await user.click(within(recent).getByRole('button', { name: 'Tesco' }));
    expect(where()).toHaveProperty('value', 'Tesco');
    expect(category().value).toBe('supermarket');
  });

  it('hides while the suggestions are open, and comes back once a shop is picked', async () => {
    const { user } = open({ recent: [{ shop: shop('tfl') }] });
    await user.type(where(), 'tes');
    expect(screen.queryByText('Recent')).toBeNull();
    await user.click(suggestion('Tesco'));
    expect(screen.getByText('Recent')).toBeTruthy();
  });

  it('stays when what is typed matches nothing, and has the full name for long ones', async () => {
    const { user } = open({ recent: [{ shop: shop('tfl') }] });
    await user.type(where(), 'zzz');
    const button = within(screen.getByText('Recent').parentElement!).getByRole('button', { name: 'Transport for London' });
    expect(button.title).toBe('Transport for London');
  });

  it('is hidden when there are none', () => {
    open();
    expect(screen.queryByText('Recent')).toBeNull();
  });
});

describe("the user's own places", () => {
  const joes: OwnPlace = { key: 'place:joescafe', name: "Joe's Café", category: 'dining' };
  const amaro: OwnPlace = { key: 'place:amaro', name: 'Amaro', category: 'dining' };

  it('sends the name typed for a place that is not listed, so it can be remembered', async () => {
    const { user, onFind } = open();
    await user.type(where(), "Joe's Café");
    await user.selectOptions(category(), 'dining');
    await user.type(amount(), '6.40');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith({ label: "Joe's Café", placeName: "Joe's Café", category: 'dining', amountPence: 640, foreign: false });
  });

  it('sends no place name when only a category is chosen, or for a catalogue shop', async () => {
    const { user, onFind } = open();
    await user.selectOptions(category(), 'dining');
    await user.type(amount(), '5');
    await user.click(findButton());
    expect(onFind.mock.calls[0][0]).not.toHaveProperty('placeName');

    await user.type(where(), 'Tesco');
    await user.click(findButton());
    expect(onFind.mock.calls[1][0]).not.toHaveProperty('placeName');
  });

  it('suggests them first, marked as yours, and picking one fills in its category', async () => {
    const { user, onFind } = open({ ownPlaces: [joes] });
    await user.type(where(), 'jo');
    expect(suggestionNames()[0]).toBe("Joe's Café");
    expect(suggestion("Joe's Café").querySelector('small')!.textContent).toBe('Eating out · Yours');

    await user.click(suggestion("Joe's Café"));
    expect(where()).toHaveProperty('value', "Joe's Café");
    expect(category().value).toBe('dining');
    await vi.waitFor(() => expect(document.activeElement).toBe(amount()));
    await user.type(amount(), '3');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ label: "Joe's Café", placeName: "Joe's Café", category: 'dining' }));
    expect(onFind.mock.calls[0][0]).not.toHaveProperty('shopId');
  });

  it('matches the name typed however it is spelt, and uses the saved name', async () => {
    const { user, onFind } = open({ ownPlaces: [joes] });
    await user.type(where(), 'joes cafe');
    expect(category().value).toBe('dining');
    await user.type(amount(), '3');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ label: "Joe's Café", placeName: "Joe's Café" }));
  });

  it('lets you choose a different category for one', async () => {
    const { user, onFind } = open({ ownPlaces: [amaro] });
    await user.type(where(), 'Amaro');
    await user.selectOptions(category(), 'entertainment');
    await user.type(amount(), '20');
    await user.click(findButton());
    expect(onFind).toHaveBeenCalledWith(expect.objectContaining({ placeName: 'Amaro', category: 'entertainment' }));
  });

  it('has a Forget button on own places only', async () => {
    const { user, onForget } = open({ ownPlaces: [joes] });
    await user.type(where(), 'jo');
    expect(screen.getAllByRole('button', { name: /^Forget/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: "Forget Joe's Café" }));
    expect(onForget).toHaveBeenCalledWith('place:joescafe');
  });

  it('shows them in Recent alongside shops, and tapping one picks it', async () => {
    const { user } = open({ recent: [{ own: amaro }, { shop: shop('tesco') }], ownPlaces: [amaro] });
    const recent = screen.getByText('Recent').parentElement!;
    expect(within(recent).getAllByRole('button').map((b) => b.textContent)).toEqual(['Amaro', 'Tesco']);
    await user.click(within(recent).getByRole('button', { name: 'Amaro' }));
    expect(where()).toHaveProperty('value', 'Amaro');
    expect(category().value).toBe('dining');
  });
});
