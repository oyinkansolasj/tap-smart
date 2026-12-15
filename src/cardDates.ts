// "When did you get this card?" Only cards with an intro offer ask, and only for the month and year.
// The card is treated as opened on the 1st of that month, so an intro offer may stop showing a little
// before it really ends, but never shows after it has ended.

import type { Card, IsoDate, RewardRule } from './engine/types.ts';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// How many years back the year list goes (this year included). Anything older is "Earlier".
export const YEARS_LISTED = 6;

export function hasIntroOffer(card: Card): boolean {
  return card.rules.some((rule) => rule.introWindow);
}

// "2026-03-01" for March 2026.
export function openedOnFor(year: number, month: number): IsoDate {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

// "Earlier" than every listed year: 1 January of the year before the oldest one listed.
export function earlierThanListed(today: IsoDate): IsoDate {
  return openedOnFor(Number(today.slice(0, 4)) - YEARS_LISTED, 1);
}

// Adds months to a "YYYY-MM-DD" date (the same sum the engine uses for intro offers).
function addMonths(date: IsoDate, months: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

// "March 2027": the month an intro offer ends, for a card opened on `openedOn`.
export function introEndMonth(rule: RewardRule, openedOn: IsoDate): string | null {
  if (!rule.introWindow) return null;
  const end = addMonths(openedOn, rule.introWindow.monthsFromCardOpen);
  return `${MONTH_NAMES[Number(end.slice(5, 7)) - 1]} ${end.slice(0, 4)}`;
}
