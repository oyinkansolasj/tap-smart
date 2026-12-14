// Setup step 2: "Which cards do you have?" Shows the user's cards and a search for adding more.

import { useState } from "react";
import { addToWallet, BANK_NAMES, cardKind, isPlan, searchCards } from "../cardSearch.ts";
import type { Card, CardIssuer } from "../engine/types.ts";
import { Icon, Shell } from "./Shell.tsx";

// Brand colours for the banks the Figma design has. Other banks get the default mark colour.
const MARK_CLASSES: Partial<Record<CardIssuer, string>> = { natwest: "natwest", revolut: "revolut" };

function BrandMark({ issuer }: { issuer: CardIssuer }) {
  return (
    <span className={`brand-mark ${MARK_CLASSES[issuer] ?? ""}`} aria-hidden="true">
      {BANK_NAMES[issuer][0]}
    </span>
  );
}

function CardName({ card }: { card: Card }) {
  return (
    <span className="wallet-name">
      <strong>{card.name}</strong>
      <small>{isPlan(card) ? `${cardKind(card)} · plan` : cardKind(card)}</small>
    </span>
  );
}

export function CardsScreen({
  cards,
  walletIds,
  onChange,
  onBack,
  onCancel,
  onSave,
  canCancel,
  saving,
  error,
}: {
  // Every card in the catalogue.
  cards: Card[];
  // The ids of the user's cards, in the order they were added.
  walletIds: string[];
  onChange: (walletIds: string[]) => void;
  onBack: () => void;
  onCancel: () => void;
  onSave: () => void;
  canCancel: boolean;
  saving: boolean;
  error: string | null;
}) {
  const [query, setQuery] = useState("");
  // Told to screen readers too, e.g. "Switched from Revolut Plus to Revolut Metal."
  const [notice, setNotice] = useState("");
  const wallet = walletIds
    .map((id) => cards.find((card) => card.id === id))
    .filter((card): card is Card => card !== undefined);
  const results = searchCards(cards, query);

  const add = (card: Card) => {
    const { walletIds: next, replaced } = addToWallet(cards, walletIds, card.id);
    setNotice(replaced ? `Switched from ${replaced.name} to ${card.name}.` : `Added ${card.name}.`);
    onChange(next);
  };
  const remove = (card: Card) => {
    setNotice(`Removed ${card.name}.`);
    onChange(walletIds.filter((id) => id !== card.id));
  };

  return (
    <Shell step={2}>
      <section className="screen cards-screen">
        <div className="eyebrow">Build your wallet</div>
        <h1>Which cards do you have?</h1>
        <p className="intro">Search for each card you pay with. You can update this later.</p>

        <div className="wallet-panel">
          <h2 className="wallet-label" id="your-cards-label">
            Your cards
          </h2>
          {wallet.length === 0 ? (
            <p className="wallet-empty">No cards yet. Search below to add one.</p>
          ) : (
            <ul className="wallet-list" aria-labelledby="your-cards-label">
              {wallet.map((card) => (
                <li className="wallet-row" key={card.id}>
                  <BrandMark issuer={card.issuer} />
                  <CardName card={card} />
                  <button
                    type="button"
                    className="remove-button"
                    aria-label={`Remove ${card.name}`}
                    onClick={() => remove(card)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="field card-search">
            <label htmlFor="card-search">Search your bank or card</label>
            <div className="input-wrap">
              <Icon name="search" size={19} />
              <input
                id="card-search"
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setNotice("");
                }}
                placeholder="e.g. Amex, NatWest, Revolut"
              />
            </div>
          </div>

          {query.trim() !== "" &&
            (results.length === 0 ? (
              <p className="search-empty">We don't support that card yet.</p>
            ) : (
              <ul className="search-results" aria-label="Search results">
                {results.map((card) => (
                  <li className="wallet-row" key={card.id}>
                    <BrandMark issuer={card.issuer} />
                    <CardName card={card} />
                    {walletIds.includes(card.id) ? (
                      <span className="added-tag">
                        <Icon name="check" size={13} /> Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="add-button"
                        aria-label={`Add ${card.name}`}
                        onClick={() => add(card)}
                      >
                        + Add
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ))}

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
          <button type="button" className="secondary-button" onClick={onBack}>
            <Icon name="back" size={17} /> Back
          </button>
          {canCancel && (
            <button type="button" className="text-button" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className="primary-button"
            onClick={onSave}
            disabled={wallet.length === 0 || saving}
          >
            {saving ? "Saving…" : "Save setup"} <Icon name="check" size={17} />
          </button>
        </div>
      </section>
    </Shell>
  );
}
