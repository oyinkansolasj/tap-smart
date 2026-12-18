// "Best card": the user's cards ranked for one purchase, with what each earns and why,
// and "Paid with this" to save the purchase on the device. The best card shows everything; on the
// others, why and the terms are folded away under "Details", so the list stays easy to read.

import { useState, type CSSProperties } from "react";
import { hasIntroOffer, introEndMonth } from "../cardDates.ts";
import { issuerFor } from "../cardSearch.ts";
import type { Card, Catalogue, RankedCard, UserCard } from "../engine/types.ts";
import { formatMoney, formatReward } from "../till.ts";
import type { PurchaseRequest } from "./FinderScreen.tsx";
import { Icon, Shell } from "./Shell.tsx";

// The top card is only "Best value" when it beats every other card the shop takes, even at 0p: abroad,
// a card with no fee that earns nothing still beats cards whose fee costs more than they earn.
// With no other card to compare (or a tie), it only gets the label if it actually earns something.
function isBest(results: RankedCard[]): boolean {
  const [top, ...rest] = results.filter((r) => r.acceptance !== "no");
  if (!top || top !== results[0]) return false;
  const next = rest[0];
  return next ? top.valuePence > next.valuePence : top.valuePence > 0;
}

function reasonText(result: RankedCard, card: Card): string {
  const rule = result.ruleId ? card.rules.find((r) => r.id === result.ruleId) : undefined;
  const parts = [rule?.description ?? `No reward rule on the ${card.name} matches this purchase.`];
  if (result.offerIds.length > 0) parts.push("Includes a shop offer.");
  if (result.capped && result.rewardUnits > 0) parts.push("Part of this purchase is over the reward cap.");
  return parts.join(" ");
}

// About the card's intro offer: when it ends if it's being used, or how to include it if the app
// doesn't know when the user got the card. Nothing once the offer has ended.
function introNote(result: RankedCard, card: Card, userCard: UserCard | undefined): string | null {
  const rule = result.ruleId ? card.rules.find((r) => r.id === result.ruleId) : undefined;
  if (rule?.introWindow && userCard?.openedOn) return `Intro offer ends in ${introEndMonth(rule, userCard.openedOn)}.`;
  if (hasIntroOffer(card) && !userCard?.openedOn) {
    return 'This card has an intro offer. To include it, add when you got the card in "My wallet".';
  }
  return null;
}

// Links to the issuer's published terms for the rule that applied (or the card, if no rule matched).
function termsUrls(result: RankedCard, card: Card): string[] {
  const rule = result.ruleId ? card.rules.find((r) => r.id === result.ruleId) : undefined;
  return (rule ?? card).verification.sourceUrls;
}

export function ResultsScreen({
  catalogue,
  request,
  results,
  userCards,
  onBack,
  onPaid,
}: {
  catalogue: Catalogue;
  request: PurchaseRequest;
  // From rank(): best first, cards the shop doesn't accept last.
  results: RankedCard[];
  // The user's saved cards, for their opening dates.
  userCards: UserCard[];
  onBack: () => void;
  // Saves the purchase. Rejects if it couldn't be saved.
  onPaid: (result: RankedCard) => Promise<void>;
}) {
  // The card this purchase was saved against. Only one per purchase, so it can't be logged twice.
  const [savedCardId, setSavedCardId] = useState<string | null>(null);
  const [savingCardId, setSavingCardId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const best = isBest(results);

  const paidWith = async (result: RankedCard) => {
    setSavingCardId(result.cardId);
    setError(null);
    try {
      await onPaid(result);
      setSavedCardId(result.cardId);
    } catch {
      setError("That purchase could not be saved on this device. Please try again.");
    } finally {
      setSavingCardId(null);
    }
  };

  return (
    <Shell>
      <section className="screen results-screen">
        <div className="results-heading">
          <div>
            <div className="eyebrow">Your recommendation</div>
            <h1>Best card</h1>
          </div>
          <div className="payment-summary">
            <span>{request.label}</span>
            <strong>{formatMoney(request.amountPence)}</strong>
          </div>
        </div>
        {error && (
          <p className="results-error" role="alert">
            {error}
          </p>
        )}
        <ol className="result-list" aria-label="Your cards, best first">
          {results.map((result, index) => {
            const card = catalogue.cards.find((c) => c.id === result.cardId)!;
            const currency = catalogue.currencies.find((c) => c.id === result.currencyId)!;
            const declined = result.acceptance === "no";
            const winner = index === 0 && best;
            const urls = termsUrls(result, card);
            const issuer = issuerFor(catalogue.issuers, card.issuer);
            const intro = introNote(result, card, userCards.find((c) => c.cardId === card.id));
            const details = (
              <>
                <p>
                  <b>Why:</b> {reasonText(result, card)}
                </p>
                {intro && <p className="intro-note">{intro}</p>}
                {urls.length > 0 && (
                  <div className="terms-links">
                    {urls.map((url, n) => (
                      <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="terms-link">
                        {urls.length > 1 ? `Terms ${n + 1}` : "Terms"}
                      </a>
                    ))}
                  </div>
                )}
              </>
            );
            return (
              <li
                className={`result-card${winner ? " winner" : ""}${declined ? " declined" : ""}`}
                key={result.cardId}
                aria-label={card.name}
              >
                {winner && (
                  <div className="best-label">
                    <Icon name="spark" size={13} /> Best value
                  </div>
                )}
                <div className="rank" aria-hidden="true">
                  {index + 1}
                </div>
                <div
                  className="mini-card"
                  aria-hidden="true"
                  style={{ "--card-color": issuer.colour } as CSSProperties}
                >
                  <span>{(issuer.shortName ?? issuer.name).toUpperCase()}</span>
                  <b>{(card.plan ?? card.type).toUpperCase()}</b>
                  {card.plan && <i>{card.type.toUpperCase()}</i>}
                </div>
                <div className="result-info">
                  <h2>{card.name}</h2>
                  {result.warnings.length > 0 && (
                    <ul className="result-warnings" aria-label="Warnings">
                      {result.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  )}
                  {request.foreign && (
                    <span className="fee-warning">
                      {result.feePence > 0
                        ? `Foreign fee ${card.foreignTransactionFeePercent}%: ${formatMoney(-result.feePence)}`
                        : "No foreign fee"}
                    </span>
                  )}
                  {index === 0 ? (
                    details
                  ) : (
                    <details className="result-details">
                      <summary>Details</summary>
                      {details}
                    </details>
                  )}
                </div>
                <div className="reward">
                  <small>Reward value</small>
                  <strong>{formatMoney(result.valuePence)}</strong>
                  <span>
                    {formatReward(result.rewardUnits, currency)}
                    {/* Points show their £ estimate, unless the goal counts them as worth nothing. */}
                    {!result.isCash && result.rewardValuePence > 0 && ` (about ${formatMoney(result.rewardValuePence)})`}
                  </span>
                </div>
                {!declined && (
                  <button
                    type="button"
                    className={savedCardId === result.cardId ? "paid-button saved" : "paid-button"}
                    disabled={savedCardId !== null || savingCardId !== null}
                    onClick={() => paidWith(result)}
                  >
                    {savedCardId === result.cardId ? (
                      <>
                        <Icon name="check" size={16} /> Saved
                      </>
                    ) : savingCardId === result.cardId ? (
                      "Saving…"
                    ) : (
                      "Paid with this"
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <button type="button" className="secondary-button new-payment" onClick={onBack}>
          <Icon name="back" size={17} /> New payment
        </button>
      </section>
    </Shell>
  );
}
