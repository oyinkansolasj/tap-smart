// "My savings": what the user has earned since they started, from purchases logged with "Paid with this".
// The total at the top follows what they want back (money, money or points, or Avios); under it, what
// each card has earned.

import type { LoggedPurchase } from "../db/db.ts";
import { issuerFor } from "../cardSearch.ts";
import type { Catalogue, Goal } from "../engine/types.ts";
import { type Earned, type PointsTotal, summariseSavings } from "../savings.ts";
import { BrandMark } from "./CardsScreen.tsx";
import { Icon, Shell } from "./Shell.tsx";

// Always in pounds, e.g. "£0.90", never "90p".
const money = (pence: number) =>
  `£${(Math.round(pence) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

export function SavingsScreen({
  catalogue,
  purchases,
  goal,
  onBack,
}: {
  catalogue: Catalogue;
  // Every purchase logged with "Paid with this".
  purchases: LoggedPurchase[];
  // What the user wants back, which decides the total at the top.
  goal: Goal;
  onBack: () => void;
}) {
  const savings = summariseSavings(catalogue, purchases, goal);
  const { headline } = savings;
  const currencyName = (id: string) => catalogue.currencies.find((c) => c.id === id)?.name ?? id;
  const pointsText = (p: PointsTotal) => `${count(p.units)} ${currencyName(p.currencyId)}`;

  // What a card (or everything) earned, one line per kind: "£2.10 back", "410 Revolut RevPoints".
  const earnedLines = (e: Earned) => [
    ...(e.cashPence > 0 ? [`${money(e.cashPence)} back`] : []),
    ...e.points.map(pointsText),
  ];
  const { cards } = savings;
  const purchaseCount = savings.purchases;

  // Lines under the big number: the rest of what was earned.
  let headlineLabel: string;
  let headlineValue: string;
  let extraTitle: string | null = null;
  let extra: string[] = [];
  let canBecome: PointsTotal[] = [];
  if (headline.kind === "cash") {
    headlineLabel = "Money back";
    headlineValue = money(headline.pence);
    // Points cards still show what they earned; with no points earned, this part doesn't appear.
    extraTitle = "Also earned";
    extra = savings.points.map((p) => `${pointsText(p)}${p.aboutPence > 0 ? ` (worth about ${money(p.aboutPence)})` : ""}`);
  } else if (headline.kind === "both") {
    headlineLabel = "Money back";
    headlineValue = money(savings.cashPence);
    extraTitle = "Points";
    extra = savings.points.length > 0 ? savings.points.map(pointsText) : ["None yet"];
  } else {
    headlineLabel = currencyName(headline.currencyId);
    headlineValue = count(headline.units);
    canBecome = headline.canBecome;
    extraTitle = "Also earned";
    const swappable = new Set([headline.currencyId, ...canBecome.map((p) => p.currencyId)]);
    extra = [
      ...(savings.cashPence > 0 ? [`${money(savings.cashPence)} money back`] : []),
      ...savings.points.filter((p) => !swappable.has(p.currencyId)).map(pointsText),
    ];
  }

  return (
    <Shell>
      <section className="screen savings-screen">
        <div className="eyebrow">Since you started</div>
        <h1>My savings</h1>

        {purchases.length === 0 ? (
          <p className="savings-empty">
            Nothing here yet. After you pay, tap <b>Paid with this</b> on your results, and what your card earned
            will show here.
          </p>
        ) : (
          <>
            <div className="savings-totals">
              <div className="savings-headline">
                <small>{headlineLabel}</small>
                <strong>{headlineValue}</strong>
              </div>
              {canBecome.length > 0 && (
                <div className="savings-extra">
                  <small>Can be swapped into {currencyName(headline.kind === "collect" ? headline.currencyId : "")}</small>
                  <ul>
                    {canBecome.map((p) => (
                      <li key={p.currencyId}>{pointsText(p)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {extra.length > 0 && (
                <div className={headline.kind === "both" ? "savings-extra points-total" : "savings-extra"}>
                  <small>{extraTitle}</small>
                  <ul>
                    {extra.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="savings-count">
                From {purchaseCount} {purchaseCount === 1 ? "purchase" : "purchases"} you logged with “Paid with this”.
              </p>
            </div>

            {cards.length > 0 && (
              <>
                <h2 className="savings-label" id="by-card-label">
                  By card
                </h2>
                <ul className="savings-cards" aria-labelledby="by-card-label">
                  {cards.map((c) => {
                    const card = catalogue.cards.find((k) => k.id === c.cardId);
                    const lines = earnedLines(c);
                    return (
                      <li className="savings-card" key={c.cardId}>
                        {card ? <BrandMark issuer={issuerFor(catalogue.issuers, card.issuer)} /> : <span className="brand-mark" aria-hidden="true" />}
                        <strong>{card?.name ?? "A card no longer listed"}</strong>
                        <small>
                          {c.purchases} {c.purchases === 1 ? "purchase" : "purchases"}
                        </small>
                        <span className={lines.length > 0 ? "savings-card-earned" : "savings-card-earned none"}>
                          {lines.length > 0 ? lines.join(" · ") : "Nothing earned yet"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <p className="savings-note">
              These are estimates from each card's terms, worked out when you logged each purchase. Your bank
              statement is the final word.
            </p>
          </>
        )}

        <button type="button" className="secondary-button savings-back" onClick={onBack}>
          <Icon name="back" size={17} /> Back
        </button>
      </section>
    </Shell>
  );
}
