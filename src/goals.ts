// The three plain-language choices on "What do you want back from your cards?", and the engine goal each one means.

import type { Goal } from './engine/types.ts';

export type GoalChoice = 'cash' | 'value' | 'flights';

// Avios are what every kind of points in the catalogue mostly turns into, so "saving for flights" collects them.
const FLIGHTS_CURRENCY = 'avios';
const FLIGHTS_BOOST_PERCENT = 25;

// "Money back" comes first and is the default: most people don't plan to spend points on flights.
export const GOAL_CHOICES: { id: GoalChoice; title: string; description: string }[] = [
  {
    id: 'cash',
    title: 'Money back',
    description: "Cash off your shopping, bills and travel. Best if you're not planning to use points for flights.",
  },
  {
    id: 'value',
    title: 'Money or points, whichever is worth more',
    description: 'Points can be swapped for flights and hotels. We count them at about 1p each.',
  },
  {
    id: 'flights',
    title: "I'm saving up for flights",
    description: "We'll favour cards that earn Avios (British Airways points), or points that turn into them.",
  },
];

export function goalFor(choice: GoalChoice): Goal {
  if (choice === 'cash') return { kind: 'cash_only' };
  if (choice === 'value') return { kind: 'max_value' };
  return { kind: 'collect_currency', targetCurrencyId: FLIGHTS_CURRENCY, boostPercent: FLIGHTS_BOOST_PERCENT };
}

// The choice to show for a saved goal. Any "collect points" goal shows as saving for flights.
export function choiceFor(goal: Goal): GoalChoice {
  if (goal.kind === 'cash_only') return 'cash';
  if (goal.kind === 'max_value') return 'value';
  return 'flights';
}
