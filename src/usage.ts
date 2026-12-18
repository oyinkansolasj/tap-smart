// How much of each card's reward limits has been used, worked out from the purchases the user logged
// with "Paid with this". The user is never asked for totals: the app only counts what was logged.
// Purchases that weren't logged are missed, so the totals can run low.
import type { LoggedPurchase } from './db/db.ts';
import { rank } from './engine/rank.ts';
import type { Card, CapPeriod, Catalogue, IsoDate, Pence, RewardCap, UserCard, UserPreferences } from './engine/types.ts';

// The goal doesn't change how many units a card earns, only what they're worth.
const ANY_PREFERENCES: UserPreferences = { goal: { kind: 'cash_only' }, pencePerUnitOverrides: {} };

interface PastPurchase {
  cardId: string;
  date: IsoDate;
  amountPence: Pence;
  unitsByRule: Record<string, number>;
}

// The user's cards, with what they've already earned towards each capped rule (and spent towards a
// spending tier) as of `date`, counting only logged purchases.
export function withUsage(catalogue: Catalogue, userCards: UserCard[], purchases: LoggedPurchase[], date: IsoDate): UserCard[] {
  const capKeys = capKeysFor(catalogue);
  const limited = new Set(catalogue.cards.filter((c) => hasLimits(c, catalogue)).map((c) => c.id));
  if (!userCards.some((u) => limited.has(u.cardId))) return userCards;

  // Replay logged purchases on cards with limits in order, so each one sees the limits as they were at
  // the time. All such cards are replayed together, because a limit can be shared between cards.
  const logged = purchases
    .filter((p) => limited.has(p.cardId) && p.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.loggedAt.localeCompare(b.loggedAt));
  const history: PastPurchase[] = [];
  for (const p of logged) {
    const card = catalogue.cards.find((c) => c.id === p.cardId)!;
    const userCard = userCards.find((u) => u.cardId === p.cardId) ?? { cardId: p.cardId };
    const known = p.shopId && catalogue.shops.some((s) => s.id === p.shopId);
    const [result] = rank({
      catalogue,
      purchase: { amountPence: p.amountPence, shopId: known ? p.shopId : undefined, category: p.category, foreignCurrency: p.foreignCurrency, date: p.date },
      userCards: [usageAt(card, catalogue, capKeys, userCard, history, p.date)],
      preferences: ANY_PREFERENCES,
    });
    history.push({ cardId: p.cardId, date: p.date, amountPence: p.amountPence, unitsByRule: result.unitsByRule });
  }

  return userCards.map((userCard) => {
    const card = catalogue.cards.find((c) => c.id === userCard.cardId);
    return card && limited.has(card.id) ? usageAt(card, catalogue, capKeys, userCard, history, date) : userCard;
  });
}

// True if the card has anything that depends on earlier purchases: a cap, a spending tier or a minimum spend.
function hasLimits(card: Card, catalogue: Catalogue): boolean {
  return (
    card.rules.some((r) => (r.cap && r.cap.period !== 'transaction') || r.tiers) ||
    card.minimumSpend !== undefined ||
    catalogue.shops.some((s) => s.offers?.some((o) => o.cap && o.cardIds.includes(card.id)))
  );
}

// Which limit each rule or offer counts towards: its own id, or its cap's sharedId.
function capKeysFor(catalogue: Catalogue): Map<string, string> {
  const keys = new Map<string, string>();
  for (const c of catalogue.cards) for (const r of c.rules) keys.set(r.id, r.cap?.sharedId ?? r.id);
  for (const s of catalogue.shops) for (const o of s.offers ?? []) keys.set(o.id, o.id);
  return keys;
}

function usageAt(card: Card, catalogue: Catalogue, capKeys: Map<string, string>, userCard: UserCard, history: PastPurchase[], date: IsoDate): UserCard {
  const caps: { id: string; cap?: RewardCap }[] = [
    ...card.rules.map((r) => ({ id: r.id, cap: r.cap })),
    ...catalogue.shops.flatMap((s) => (s.offers ?? []).filter((o) => o.cardIds.includes(card.id)).map((o) => ({ id: o.id, cap: o.cap }))),
  ];
  const earned: Record<string, number> = {};
  for (const { id, cap } of caps) {
    if (!cap || cap.period === 'transaction') continue;
    const key = cap.sharedId ?? id;
    // Without a card year, count the last 12 months: that can only overcount what's been used,
    // so the app never promises more than the cap allows.
    const from = periodStart(cap.period, date, userCard.openedOn) ?? addMonths(date, -12);
    let used = 0;
    for (const p of history) {
      if (p.date < from) continue;
      for (const [ruleId, units] of Object.entries(p.unitsByRule)) if (capKeys.get(ruleId) === key) used += units;
    }
    if (used > 0) earned[key] = used;
  }

  // Spending tiers (and minimum spends) count this card's spend in one period. Without a card year,
  // count nothing: the card then stays on its lower rate rather than reaching a higher one too early.
  const spendPeriod = card.rules.find((r) => r.tiers)?.tierPeriod ?? card.minimumSpend?.period;
  const spendFrom = spendPeriod ? periodStart(spendPeriod, date, userCard.openedOn) : undefined;
  const spent = spendFrom
    ? history.filter((p) => p.cardId === card.id && p.date >= spendFrom).reduce((sum, p) => sum + p.amountPence, 0)
    : 0;

  return {
    ...userCard,
    ...(Object.keys(earned).length > 0 ? { rewardEarnedByRuleUnits: earned } : {}),
    ...(spent > 0 ? { spendThisPeriodPence: spent } : {}),
  };
}

// The first day of the period that `date` falls in, or undefined if it depends on a card year we don't know.
export function periodStart(period: Exclude<CapPeriod, 'transaction'>, date: IsoDate, openedOn: IsoDate | undefined): IsoDate | undefined {
  switch (period) {
    case 'month':
      return `${date.slice(0, 7)}-01`;
    case 'calendar_year':
      return `${date.slice(0, 4)}-01-01`;
    case 'offer_lifetime':
      return openedOn ?? '0000-01-01';
    case 'cardmember_year': {
      if (!openedOn) return undefined;
      let start = openedOn;
      while (addMonths(start, 12) <= date) start = addMonths(start, 12);
      return start;
    }
  }
}

function addMonths(date: IsoDate, months: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
