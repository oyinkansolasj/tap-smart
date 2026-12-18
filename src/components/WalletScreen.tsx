// "My wallet": the cards the user has, what they want back, and their data. Opened from "Which card?"
// when they need it. Adding cards happens on the search screen (CardsScreen.tsx).

import { useState } from "react";
import { hasIntroOffer } from "../cardDates.ts";
import { issuerFor } from "../cardSearch.ts";
import type { Card, IsoDate, Issuer } from "../engine/types.ts";
import { GOAL_CHOICES, type GoalChoice } from "../goals.ts";
import { todayLocal } from "../till.ts";
import { BrandMark, CardDateField, CardName, DeleteAllData } from "./CardsScreen.tsx";
import { Icon, Shell } from "./Shell.tsx";

export function WalletScreen({
  cards,
  issuers,
  walletIds,
  onChange,
  openedOn,
  onOpenedOnChange,
  goal,
  today = todayLocal(),
  onChangeGoal,
  onAddCard,
  onCancel,
  onSave,
  saving,
  error,
  onDeleteAll,
}: {
  // Every card in the catalogue, and the banks they're from.
  cards: Card[];
  issuers: Issuer[];
  // The ids of the user's cards, in the order they were added.
  walletIds: string[];
  onChange: (walletIds: string[]) => void;
  // When the user got each card, by card id. Only asked for cards with an intro offer.
  openedOn: Record<string, IsoDate>;
  onOpenedOnChange: (cardId: string, openedOn: IsoDate | undefined) => void;
  goal: GoalChoice;
  // Today's date, for the year list and to rule out future months.
  today?: IsoDate;
  onChangeGoal: () => void;
  onAddCard: () => void;
  onCancel: () => void;
  onSave: () => void;
  saving: boolean;
  error: string | null;
  // Deletes everything saved on the device.
  onDeleteAll: () => Promise<void>;
}) {
  // Told to screen readers too, e.g. "Removed Monzo Flex."
  const [notice, setNotice] = useState("");
  const wallet = walletIds
    .map((id) => cards.find((card) => card.id === id))
    .filter((card): card is Card => card !== undefined);
  const goalTitle = GOAL_CHOICES.find((choice) => choice.id === goal)?.title;

  const remove = (card: Card) => {
    setNotice(`Removed ${card.name}.`);
    onChange(walletIds.filter((id) => id !== card.id));
  };

  return (
    <Shell>
      <section className="screen wallet-screen">
        <h1>My wallet</h1>

        <div className="goal-summary">
          <span>
            <small>You want back</small>
            <strong>{goalTitle}</strong>
          </span>
          <button type="button" className="text-button" onClick={onChangeGoal}>
            Change
          </button>
        </div>

        <div className="wallet-panel">
          <h2 className="wallet-label" id="your-cards-label">
            Your cards
          </h2>
          {wallet.length === 0 ? (
            <p className="wallet-empty">No cards. Add at least one card to save.</p>
          ) : (
            <ul className="wallet-list" aria-labelledby="your-cards-label">
              {wallet.map((card) => (
                <li className="wallet-row" key={card.id}>
                  <BrandMark issuer={issuerFor(issuers, card.issuer)} />
                  <CardName card={card} />
                  <button
                    type="button"
                    className="remove-button"
                    aria-label={`Remove ${card.name}`}
                    onClick={() => remove(card)}
                  >
                    ✕
                  </button>
                  {hasIntroOffer(card) && (
                    <CardDateField
                      card={card}
                      value={openedOn[card.id]}
                      today={today}
                      onChange={(date) => onOpenedOnChange(card.id, date)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="secondary-button add-card-button" onClick={onAddCard}>
            + Add a card
          </button>
          <p className="wallet-notice" role="status">
            {notice}
          </p>
          {error && (
            <p className="wallet-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="actions setup-actions">
          <button type="button" className="text-button" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={onSave}
            disabled={wallet.length === 0 || saving}
          >
            {saving ? "Saving…" : "Save changes"} <Icon name="check" size={17} />
          </button>
        </div>

        <div className="your-data">
          <p className="privacy-note">
            <Icon name="lock" size={13} /> Everything you enter stays on this device. Nothing is sent anywhere.
          </p>
          <DeleteAllData onDelete={onDeleteAll} />
        </div>
      </section>
    </Shell>
  );
}
