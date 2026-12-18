// Runs the real Dexie code against an in-memory IndexedDB, since Node has no IndexedDB of its own.
import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addCard,
  db,
  DEFAULT_PREFERENCES,
  deleteAllData,
  getPreferences,
  listCards,
  logPurchase,
  listPlaces,
  listPurchases,
  rememberOwnPlace,
  rememberShop,
  forgetPlace,
  removeCard,
  savePreferences,
  saveSetup,
  updateCard,
  WhichCardDB,
} from './db.ts';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('cards', () => {
  it('starts with no cards', async () => {
    expect(await listCards()).toEqual([]);
  });

  it('lists added cards oldest first, in the shape rank() takes', async () => {
    await addCard({ cardId: 'revolut-metal' });
    await new Promise((r) => setTimeout(r, 2)); // so the two cards get different addedAt times
    await addCard({ cardId: 'natwest-reward-credit', openedOn: '2025-03-01' });
    expect(await listCards()).toEqual([{ cardId: 'revolut-metal' }, { cardId: 'natwest-reward-credit', openedOn: '2025-03-01' }]);
  });

  it('refuses to add the same card twice', async () => {
    await addCard({ cardId: 'revolut-metal' });
    await expect(addCard({ cardId: 'revolut-metal' })).rejects.toThrow('card "revolut-metal" is already added');
  });

  it('updates a card without touching its other details', async () => {
    await addCard({ cardId: 'amex-platinum-cashback-everyday', openedOn: '2026-06-01' });
    await updateCard('amex-platinum-cashback-everyday', { spendThisPeriodPence: 120000 });
    expect(await listCards()).toEqual([
      { cardId: 'amex-platinum-cashback-everyday', openedOn: '2026-06-01', spendThisPeriodPence: 120000 },
    ]);
  });

  it('refuses to update a card that was never added', async () => {
    await expect(updateCard('nope', { openedOn: '2026-01-01' })).rejects.toThrow('card "nope" has not been added');
  });

  it('removes a card', async () => {
    await addCard({ cardId: 'revolut-metal' });
    await removeCard('revolut-metal');
    expect(await listCards()).toEqual([]);
  });
});

describe('preferences', () => {
  it('uses the defaults (max value, no overrides) until the user saves some', async () => {
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it('saves and replaces preferences', async () => {
    await savePreferences({ goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} });
    await savePreferences({ goal: { kind: 'collect_currency', targetCurrencyId: 'avios' }, pencePerUnitOverrides: { revpoints: 1.5 } });
    expect(await getPreferences()).toEqual({
      goal: { kind: 'collect_currency', targetCurrencyId: 'avios' },
      pencePerUnitOverrides: { revpoints: 1.5 },
    });
    expect(await db.preferences.count()).toBe(1);
  });
});

describe('saving the setup screen', () => {
  it('adds ticked cards, removes unticked ones, keeps details of cards that stay, and saves the goal', async () => {
    await addCard({ cardId: 'natwest-reward-credit', openedOn: '2025-03-01', spendThisPeriodPence: 5000 });
    await addCard({ cardId: 'revolut-plus' });

    const goal = { goal: { kind: 'cash_only' as const }, pencePerUnitOverrides: {} };
    await saveSetup([{ cardId: 'natwest-reward-credit', openedOn: '2025-03-01' }, { cardId: 'revolut-metal' }], goal);

    const cards = await listCards();
    expect(cards.map((c) => c.cardId).sort()).toEqual(['natwest-reward-credit', 'revolut-metal']);
    expect(cards.find((c) => c.cardId === 'natwest-reward-credit')).toEqual({
      cardId: 'natwest-reward-credit',
      openedOn: '2025-03-01',
      spendThisPeriodPence: 5000,
    });
    expect(await getPreferences()).toEqual(goal);
  });

  it('saves, changes and clears opening dates', async () => {
    const goal = { goal: { kind: 'cash_only' as const }, pencePerUnitOverrides: {} };
    await addCard({ cardId: 'amex-platinum-cashback-everyday', openedOn: '2025-03-01', spendThisPeriodPence: 5000 });

    await saveSetup([{ cardId: 'amex-platinum-cashback-everyday', openedOn: '2026-06-01' }, { cardId: 'revolut-metal', openedOn: '2024-01-01' }], goal);
    expect(await listCards()).toEqual([
      { cardId: 'amex-platinum-cashback-everyday', openedOn: '2026-06-01', spendThisPeriodPence: 5000 },
      { cardId: 'revolut-metal', openedOn: '2024-01-01' },
    ]);

    await saveSetup([{ cardId: 'amex-platinum-cashback-everyday' }, { cardId: 'revolut-metal' }], goal);
    expect(await listCards()).toEqual([
      { cardId: 'amex-platinum-cashback-everyday', spendThisPeriodPence: 5000 },
      { cardId: 'revolut-metal' },
    ]);
  });

  it('saves nothing if any part fails', async () => {
    await addCard({ cardId: 'revolut-plus' });
    // A card id that IndexedDB can't use as a key makes the add fail part-way through.
    await expect(saveSetup([{ cardId: null as unknown as string }], { goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} })).rejects.toThrow();
    expect(await listCards()).toEqual([{ cardId: 'revolut-plus' }]);
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('purchases', () => {
  const base = {
    date: '2026-11-18',
    amountPence: 4000,
    category: 'supermarket' as const,
    foreignCurrency: false,
    cardId: 'natwest-reward-credit',
    ruleId: 'natwest-credit-supermarket',
    currencyId: 'natwest-rewards',
    rewardUnits: 0.4,
    valuePence: 40,
  };

  it('logs a purchase with the time it was logged', async () => {
    await logPurchase({ ...base, shopId: 'tesco' });
    const [row] = await db.purchases.toArray();
    expect(row).toMatchObject({ ...base, shopId: 'tesco' });
    expect(Date.parse(row.loggedAt)).not.toBeNaN();
  });

  it('returns the purchase as stored, and lists purchases oldest first', async () => {
    const first = await logPurchase({ ...base, shopId: 'tesco' });
    const second = await logPurchase({ ...base, amountPence: 1000 });
    expect(first.id).toBeDefined();
    expect(await listPurchases()).toEqual([first, second]);
  });
});

describe('deleting all data', () => {
  it('deletes cards, preferences, purchases and places, and the app starts empty', async () => {
    await addCard({ cardId: 'natwest-reward-credit', openedOn: '2026-01-01' });
    await savePreferences({ goal: { kind: 'max_value' }, pencePerUnitOverrides: { avios: 1.5 } });
    await logPurchase({
      date: '2026-11-18', amountPence: 4000, category: 'supermarket', foreignCurrency: false, cardId: 'natwest-reward-credit',
      ruleId: null, currencyId: 'natwest-rewards', rewardUnits: 0, valuePence: 0,
    });
    await rememberOwnPlace("Joe's Café", 'dining');

    await deleteAllData();

    expect(await listCards()).toEqual([]);
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(await listPurchases()).toEqual([]);
    expect(await listPlaces()).toEqual([]);
  });
});

describe('places', () => {
  const at = (minute: number) => new Date(`2026-12-15T10:${String(minute).padStart(2, '0')}:00Z`);

  it('lists shops and own places newest first, each once', async () => {
    await rememberShop('tesco', at(1));
    await rememberOwnPlace("Joe's Café", 'dining', at(2));
    await rememberShop('tfl', at(3));
    await rememberShop('tesco', at(4));
    expect((await listPlaces()).map((p) => p.key)).toEqual(['shop:tesco', 'shop:tfl', 'place:joescafe']);
  });

  it('treats differently spelt names as the same place, keeping the first name and the newest category', async () => {
    await rememberOwnPlace("Joe's Café", 'dining', at(1));
    await rememberOwnPlace('  joes cafe ', 'entertainment', at(2));
    expect(await listPlaces()).toEqual([
      { key: 'place:joescafe', name: "Joe's Café", category: 'entertainment', lastUsedAt: at(2).toISOString() },
    ]);
  });

  it('will not save a place with no letters or digits in its name', async () => {
    await expect(rememberOwnPlace(' !! ', 'dining')).rejects.toThrow();
    expect(await listPlaces()).toEqual([]);
  });

  it('forgets a place but keeps purchases made there', async () => {
    await rememberOwnPlace('Amaro', 'dining', at(1));
    await logPurchase({
      date: '2026-12-15', amountPence: 1500, category: 'dining', placeName: 'Amaro', foreignCurrency: false,
      cardId: 'natwest-reward-credit', ruleId: null, currencyId: 'natwest-rewards', rewardUnits: 0, valuePence: 0,
    });
    await forgetPlace('place:amaro');
    expect(await listPlaces()).toEqual([]);
    expect(await db.purchases.count()).toBe(1);
  });
});

it('upgrading from version 2 adds places, with the shops already paid at (newest time for each)', async () => {
  const name = 'upgrade-places-test';
  const v2 = new Dexie(name);
  v2.version(1).stores({ cards: 'cardId, addedAt', preferences: 'id' });
  v2.version(2).stores({ purchases: '++id, loggedAt, shopId, cardId' });
  const purchase = { date: '2026-12-01', amountPence: 100, category: 'supermarket', foreignCurrency: false, cardId: 'x', ruleId: null, currencyId: 'x', rewardUnits: 0, valuePence: 0 };
  await v2.table('purchases').bulkAdd([
    { ...purchase, shopId: 'tesco', loggedAt: '2026-12-01T10:00:00.000Z' },
    { ...purchase, shopId: 'tfl', loggedAt: '2026-12-02T10:00:00.000Z' },
    { ...purchase, shopId: 'tesco', loggedAt: '2026-12-03T10:00:00.000Z' },
    { ...purchase, category: 'dining', loggedAt: '2026-12-04T10:00:00.000Z' },
  ]);
  v2.close();

  const v3 = new WhichCardDB(name);
  expect(await v3.places.orderBy('lastUsedAt').reverse().toArray()).toEqual([
    { key: 'shop:tesco', shopId: 'tesco', lastUsedAt: '2026-12-03T10:00:00.000Z' },
    { key: 'shop:tfl', shopId: 'tfl', lastUsedAt: '2026-12-02T10:00:00.000Z' },
  ]);
  expect(await v3.purchases.count()).toBe(4);
  await v3.delete();
});

it('upgrading from version 1 keeps saved cards and preferences, and adds the purchases table', async () => {
  const name = 'upgrade-test';
  const v1 = new Dexie(name);
  v1.version(1).stores({ cards: 'cardId, addedAt', preferences: 'id' });
  await v1.table('cards').add({ cardId: 'revolut-metal', addedAt: '2026-01-01T00:00:00.000Z' });
  await v1.table('preferences').put({ id: 'me', goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} });
  v1.close();

  const v2 = new WhichCardDB(name);
  expect(await v2.cards.toArray()).toEqual([{ cardId: 'revolut-metal', addedAt: '2026-01-01T00:00:00.000Z' }]);
  expect(await v2.preferences.get('me')).toMatchObject({ goal: { kind: 'cash_only' } });
  expect(await v2.purchases.count()).toBe(0);
  await v2.delete();
});

it('keeps data after the database is closed and opened again (like reloading the app)', async () => {
  await addCard({ cardId: 'revolut-metal' });
  await savePreferences({ goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} });
  db.close();

  const reopened = new WhichCardDB();
  expect(await reopened.cards.toArray()).toMatchObject([{ cardId: 'revolut-metal' }]);
  expect(await reopened.preferences.get('me')).toMatchObject({ goal: { kind: 'cash_only' } });
  reopened.close();
  await db.open();
});
