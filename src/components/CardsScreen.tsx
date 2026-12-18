// Setup step 2: "Which cards do you have?" Shows the user's cards and a search for adding more.

import { useEffect, useRef, useState } from "react";
import { earlierThanListed, hasIntroOffer, MONTH_NAMES, openedOnFor, YEARS_LISTED } from "../cardDates.ts";
import { addToWallet, cardKind, isPlan, issuerFor, searchCards } from "../cardSearch.ts";
import type { Card, IsoDate, Issuer } from "../engine/types.ts";
import { todayLocal } from "../till.ts";
import { Icon, Shell } from "./Shell.tsx";

// Dark text on light badges (e.g. Revolut's), white on dark ones.
function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

function BrandMark({ issuer }: { issuer: Issuer }) {
  const background = issuer.markColour ?? issuer.colour;
  return (
    <span
      className="brand-mark"
      aria-hidden="true"
      style={{ background, color: isLight(background) ? "#0d110f" : "#ffffff" }}
    >
      {issuer.name[0]}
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

// "When did you get this card?" Month and year only. Both can be left blank; the date only counts once
// both are picked (or the year is "Earlier", where the month doesn't matter for an intro offer).
function CardDateField({
  card,
  value,
  today,
  onChange,
}: {
  card: Card;
  value: IsoDate | undefined;
  today: IsoDate;
  onChange: (openedOn: IsoDate | undefined) => void;
}) {
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const years = Array.from({ length: YEARS_LISTED }, (_, n) => thisYear - n);
  // What's picked so far: "" (nothing), a year like "2026", or "earlier"; a month is "1" to "12".
  const [year, setYear] = useState(() =>
    !value ? "" : Number(value.slice(0, 4)) < years[years.length - 1] ? "earlier" : value.slice(0, 4),
  );
  const [month, setMonth] = useState(() => (value && year !== "earlier" ? String(Number(value.slice(5, 7))) : ""));

  const update = (nextYear: string, nextMonth: string) => {
    // No future months: picking this year clears a month that hasn't happened yet.
    if (Number(nextYear) === thisYear && Number(nextMonth) > thisMonth) nextMonth = "";
    setYear(nextYear);
    setMonth(nextMonth);
    if (nextYear === "earlier") onChange(earlierThanListed(today));
    else if (nextYear && nextMonth) onChange(openedOnFor(Number(nextYear), Number(nextMonth)));
    else onChange(undefined);
  };

  return (
    <fieldset className="date-field" aria-label={`When did you get the ${card.name}?`}>
      <legend>When did you get this card?</legend>
      <div className="date-selects">
        {year !== "earlier" && (
          <select aria-label="Month" value={month} onChange={(event) => update(year, event.target.value)}>
            <option value="">Month</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={String(i + 1)} disabled={Number(year) === thisYear && i + 1 > thisMonth}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Year" value={year} onChange={(event) => update(event.target.value, month)}>
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
          <option value="earlier">Earlier</option>
        </select>
      </div>
      <small>This card has an intro offer. Leave blank if you're not sure.</small>
    </fieldset>
  );
}

// "Delete all my data", with a second step so it can't be tapped by accident.
function DeleteAllData({ onDelete }: { onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const keepButton = useRef<HTMLButtonElement>(null);

  // Move focus to the safe choice when the question appears.
  useEffect(() => {
    if (confirming) keepButton.current?.focus();
  }, [confirming]);

  const remove = async () => {
    setDeleting(true);
    setFailed(false);
    try {
      await onDelete();
    } catch {
      setFailed(true);
      setDeleting(false);
    }
  };

  if (!confirming) {
    return (
      <button type="button" className="text-button delete-data-button" onClick={() => setConfirming(true)}>
        Delete all my data
      </button>
    );
  }
  return (
    <div className="delete-confirm" role="group" aria-labelledby="delete-confirm-text">
      <p id="delete-confirm-text">
        Delete your cards, logged purchases and places from this device? This can't be undone.
      </p>
      {failed && (
        <p className="wallet-error" role="alert">
          Your data could not be deleted. Try again.
        </p>
      )}
      <div className="delete-confirm-actions">
        <button type="button" className="secondary-button" ref={keepButton} onClick={() => setConfirming(false)} disabled={deleting}>
          Keep my data
        </button>
        <button type="button" className="danger-button" onClick={remove} disabled={deleting}>
          {deleting ? "Deleting…" : "Delete everything"}
        </button>
      </div>
    </div>
  );
}

export function CardsScreen({
  cards,
  issuers,
  walletIds,
  onChange,
  openedOn,
  onOpenedOnChange,
  today = todayLocal(),
  onBack,
  onCancel,
  onSave,
  canCancel,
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
  // Today's date, for the year list and to rule out future months.
  today?: IsoDate;
  onBack: () => void;
  onCancel: () => void;
  onSave: () => void;
  canCancel: boolean;
  saving: boolean;
  error: string | null;
  // Deletes everything saved on the device. Only given once there's something saved.
  onDeleteAll?: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  // Told to screen readers too, e.g. "Switched from Revolut Plus to Revolut Metal."
  const [notice, setNotice] = useState("");
  const wallet = walletIds
    .map((id) => cards.find((card) => card.id === id))
    .filter((card): card is Card => card !== undefined);
  const results = searchCards(cards, issuers, query);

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
        <p className="privacy-note">
          <Icon name="lock" size={13} /> Everything you enter stays on this device. Nothing is sent anywhere.
        </p>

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
                    <BrandMark issuer={issuerFor(issuers, card.issuer)} />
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

        {onDeleteAll && (
          <div className="your-data">
            <DeleteAllData onDelete={onDeleteAll} />
          </div>
        )}
      </section>
    </Shell>
  );
}
