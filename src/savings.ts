// "My savings": what the user has earned since they started, added up from the purchases they logged
// with "Paid with this", in total and for each card. Each purchase counts what it earned when it was
// logged. Money back from every card adds up; each kind of points is kept separate.

import type { Catalogue, Goal, Pence, RewardCurrency } from "./engine/types.ts";
import type { LoggedPurchase } from "./db/db.ts";

// An amount of one kind of points, e.g. 2,300 Avios, and roughly what it's worth.
export interface PointsTotal {
  currencyId: string;
  units: number;
  // At the catalogue's usual value per point. An estimate: what points are worth depends on how they're spent.
  aboutPence: Pence;
}

export interface Earned {
  // Money back, from every card that pays it.
  cashPence: Pence;
  // Each kind of points, the most valuable first.
  points: PointsTotal[];
}

export interface CardSavings extends Earned {
  cardId: string;
  // How many purchases were logged with "Paid with this" on this card.
  purchases: number;
}

// The big number at the top, following what the user wants back.
export type Headline =
  | { kind: "cash"; pence: Pence }
  // Money back and points, as two separate totals (they can't fairly be added together).
  | { kind: "both" }
  // Points of the kind being collected (e.g. Avios), and other points that can be swapped into them.
  | { kind: "collect"; currencyId: string; units: number; canBecome: PointsTotal[] };

export interface Savings extends Earned {
  purchases: number;
  headline: Headline;
  // Each card used, the one that earned the most first.
  cards: CardSavings[];
}

function earnedFrom(currencies: RewardCurrency[], purchases: LoggedPurchase[]): Earned {
  let cashPence = 0;
  const points = new Map<string, number>();
  for (const purchase of purchases) {
    const currency = currencies.find((c) => c.id === purchase.currencyId);
    // A reward type that's no longer in the catalogue can't be shown, so it isn't counted.
    if (!currency || purchase.rewardUnits <= 0) continue;
    if (currency.kind === "cash") cashPence += purchase.rewardUnits * 100;
    else points.set(currency.id, (points.get(currency.id) ?? 0) + purchase.rewardUnits);
  }
  return {
    cashPence: Math.round(cashPence),
    points: [...points]
      .map(([currencyId, units]) => ({
        currencyId,
        units,
        aboutPence: units * (currencies.find((c) => c.id === currencyId)?.defaultPencePerUnit ?? 0),
      }))
      .sort((a, b) => b.aboutPence - a.aboutPence || b.units - a.units),
  };
}

const worth = (e: Earned) => e.cashPence + e.points.reduce((sum, p) => sum + p.aboutPence, 0);

export function summariseSavings(catalogue: Catalogue, purchases: LoggedPurchase[], goal: Goal): Savings {
  const { currencies } = catalogue;
  const total = earnedFrom(currencies, purchases);

  const byCard = new Map<string, LoggedPurchase[]>();
  for (const purchase of purchases) byCard.set(purchase.cardId, [...(byCard.get(purchase.cardId) ?? []), purchase]);
  const cards = [...byCard]
    .map(([cardId, logged]) => ({ cardId, purchases: logged.length, ...earnedFrom(currencies, logged) }))
    .sort((a, b) => worth(b) - worth(a) || b.purchases - a.purchases);

  let headline: Headline;
  if (goal.kind === "cash_only") {
    headline = { kind: "cash", pence: total.cashPence };
  } else if (goal.kind === "max_value") {
    headline = { kind: "both" };
  } else {
    const target = goal.targetCurrencyId ?? "avios";
    // Only points that swap straight into the target count as "can become": the swap isn't automatic.
    const swappable = (id: string) =>
      currencies.find((c) => c.id === id)?.transferPartners?.some((t) => t.toCurrencyId === target) ?? false;
    headline = {
      kind: "collect",
      currencyId: target,
      units: total.points.find((p) => p.currencyId === target)?.units ?? 0,
      canBecome: total.points.filter((p) => p.currencyId !== target && swappable(p.currencyId)),
    };
  }

  return { purchases: purchases.length, ...total, headline, cards };
}
