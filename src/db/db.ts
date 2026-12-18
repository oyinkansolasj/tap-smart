// The on-device database (IndexedDB via Dexie). Holds the user's own data only: which cards they have
// and how they value rewards. The catalogue is not stored here; it comes from public/catalog.json.
// Nothing in this database leaves the device.

import { Dexie, type EntityTable } from 'dexie';
import type { Category, IsoDate, Pence, UserCard, UserPreferences } from '../engine/types.ts';
import { normalise } from '../till.ts';

// A card the user has, plus when they added it (so the list keeps its order).
export interface StoredCard extends UserCard {
  addedAt: string;
}

// The user's preferences, stored as a single row.
export interface StoredPreferences extends UserPreferences {
  id: 'me';
}

// "Money back" until the user picks a goal: right for most people (see src/goals.ts).
export const DEFAULT_PREFERENCES: UserPreferences = { goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} };

// A purchase the user logged with "Paid with this", with what the app worked out it would earn.
export interface LoggedPurchase {
  id?: number;
  // When it was logged (full timestamp), and the day of the purchase (local date).
  loggedAt: string;
  date: IsoDate;
  amountPence: Pence;
  // Missing when the shop wasn't in the catalogue and the user picked a category instead.
  shopId?: string;
  // The name the user typed for a place that isn't in the catalogue, if they typed one.
  placeName?: string;
  category: Category;
  foreignCurrency: boolean;
  cardId: string;
  ruleId: string | null;
  currencyId: string;
  rewardUnits: number;
  valuePence: number;
}

// A place the user has looked up with "Find best card": a shop from the catalogue, or one of their own
// (a name they typed, with the category they chose). Recent shows the newest ones.
export type Place = { key: string; lastUsedAt: string } & (
  | { shopId: string; name?: never; category?: never }
  | { shopId?: never; name: string; category: Category }
);

// One row per shop or own place. Own places with the same name, ignoring case, spaces and
// punctuation ("Joe's Café", "joes cafe"), are the same place.
const shopKey = (shopId: string) => `shop:${shopId}`;
const ownPlaceKey = (name: string) => `place:${normalise(name)}`;

export class WhichCardDB extends Dexie {
  // `declare` (not `!`) so the class fields don't overwrite the tables Dexie sets up.
  declare cards: EntityTable<StoredCard, 'cardId'>;
  declare preferences: EntityTable<StoredPreferences, 'id'>;
  declare purchases: EntityTable<LoggedPurchase, 'id'>;
  declare places: EntityTable<Place, 'key'>;

  constructor(name = 'which-card') {
    super(name);
    // Only the primary key and fields we search by are listed here. To change the schema,
    // add a new version below; never edit an old one (users' devices already have it).
    this.version(1).stores({
      cards: 'cardId, addedAt',
      preferences: 'id',
    });
    // v2: purchases logged with "Paid with this". Cards and preferences are kept as they are.
    this.version(2).stores({
      purchases: '++id, loggedAt, shopId, cardId',
    });
    // v3: places looked up, for Recent and the user's own places. Shops already paid at are copied
    // in, so Recent doesn't go empty after the upgrade.
    this.version(3)
      .stores({ places: 'key, lastUsedAt' })
      .upgrade(async (tx) => {
        const latest = new Map<string, string>();
        await tx.table<LoggedPurchase>('purchases').each((p) => {
          if (p.shopId && p.loggedAt > (latest.get(p.shopId) ?? '')) latest.set(p.shopId, p.loggedAt);
        });
        await tx
          .table<Place>('places')
          .bulkPut([...latest].map(([shopId, lastUsedAt]) => ({ key: shopKey(shopId), shopId, lastUsedAt })));
      });
  }
}

export const db = new WhichCardDB();

// Cards

// The user's cards, oldest first (cards added at the same moment by card id), in the shape rank() takes.
export async function listCards(): Promise<UserCard[]> {
  const rows = await db.cards.orderBy('addedAt').toArray();
  return rows.map((row) => {
    const card: UserCard & { addedAt?: string } = { ...row };
    delete card.addedAt;
    return card;
  });
}

// Adds a card. Throws if the user already has it.
export async function addCard(card: UserCard): Promise<void> {
  if (await db.cards.get(card.cardId)) throw new Error(`card "${card.cardId}" is already added`);
  await db.cards.add({ ...card, addedAt: new Date().toISOString() });
}

// Changes details of a card the user has, e.g. when it was opened or how much has been spent on it.
export async function updateCard(cardId: string, changes: Partial<Omit<UserCard, 'cardId'>>): Promise<void> {
  const updated = await db.cards.update(cardId, changes);
  if (updated === 0) throw new Error(`card "${cardId}" has not been added`);
}

export async function removeCard(cardId: string): Promise<void> {
  await db.cards.delete(cardId);
}

// Preferences

export async function getPreferences(): Promise<UserPreferences> {
  const row = await db.preferences.get('me');
  if (!row) return DEFAULT_PREFERENCES;
  return { goal: row.goal, pencePerUnitOverrides: row.pencePerUnitOverrides };
}

export async function savePreferences(preferences: UserPreferences): Promise<void> {
  await db.preferences.put({ ...preferences, id: 'me' });
}

// Purchases

// Saves a purchase and returns it as stored.
export async function logPurchase(purchase: Omit<LoggedPurchase, 'id' | 'loggedAt'>): Promise<LoggedPurchase> {
  const logged: LoggedPurchase = { ...purchase, loggedAt: new Date().toISOString() };
  const id = await db.purchases.add(logged);
  return { ...logged, id };
}

// Every logged purchase, oldest first.
export async function listPurchases(): Promise<LoggedPurchase[]> {
  return db.purchases.orderBy('id').toArray();
}

// Places

// Every place looked up, most recent first.
export async function listPlaces(): Promise<Place[]> {
  return db.places.orderBy('lastUsedAt').reverse().toArray();
}

// Notes that a catalogue shop was just looked up.
export async function rememberShop(shopId: string, now = new Date()): Promise<void> {
  await db.places.put({ key: shopKey(shopId), shopId, lastUsedAt: now.toISOString() });
}

// Saves a place the user typed, with the category they chose. If it's already saved, the name is kept
// as first typed and the category is updated.
export async function rememberOwnPlace(name: string, category: Category, now = new Date()): Promise<void> {
  const key = ownPlaceKey(name);
  if (!key.slice('place:'.length)) throw new Error('a place needs a name');
  await db.transaction('rw', db.places, async () => {
    const existing = await db.places.get(key);
    const savedName = existing?.name ?? name.trim();
    await db.places.put({ key, name: savedName, category, lastUsedAt: now.toISOString() });
  });
}

// Forgets a place. Purchases already logged there are kept.
export async function forgetPlace(key: string): Promise<void> {
  await db.places.delete(key);
}

// Setup screen

// Everything

// Deletes everything the app has saved on this device: cards, goal and point values, logged purchases
// and places. Either all of it is deleted or none.
export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [db.cards, db.preferences, db.purchases, db.places], async () => {
    await Promise.all([db.cards.clear(), db.preferences.clear(), db.purchases.clear(), db.places.clear()]);
  });
}

// A card on the setup screen: which card, and when the user got it (if they said).
export interface SetupCard {
  cardId: string;
  openedOn?: IsoDate;
}

// Saves the setup screen in one go: the user's cards and the goal. Each card's opening date is set to
// what the screen says (removed if it says none); other details of cards already added (spend so far)
// are kept. Cards no longer listed are removed. Either all of it is saved or none.
export async function saveSetup(cards: SetupCard[], preferences: UserPreferences): Promise<void> {
  await db.transaction('rw', db.cards, db.preferences, async () => {
    const existing = await db.cards.toArray();
    const keep = new Set(cards.map((c) => c.cardId));
    await db.cards.bulkDelete(existing.filter((c) => !keep.has(c.cardId)).map((c) => c.cardId));
    const now = new Date().toISOString();
    const rows = cards.map(({ cardId, openedOn }) => {
      const row: StoredCard = { ...(existing.find((c) => c.cardId === cardId) ?? { cardId, addedAt: now }) };
      if (openedOn) row.openedOn = openedOn;
      else delete row.openedOn;
      return row;
    });
    await db.cards.bulkPut(rows);
    await db.preferences.put({ ...preferences, id: 'me' });
  });
}
