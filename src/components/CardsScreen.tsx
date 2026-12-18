// "Which cards do you have?": the search for adding cards. The cards the user has are looked after on
// "My wallet" (WalletScreen.tsx); this screen only adds them.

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

export function BrandMark({ issuer }: { issuer: Issuer }) {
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

export function CardName({ card }: { card: Card }) {
  return (
    <span className="wallet-name">
      <strong>{card.name}</strong>
      <small>{isPlan(card) ? `${cardKind(card)} · plan` : cardKind(card)}</small>
    </span>
  );
}

// "When did you get this card?" Month and year only. Both can be left blank; the date only counts once
// both are picked (or the year is "Earlier", where the month doesn't matter for an intro offer).
export function CardDateField({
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
export function DeleteAllData({ onDelete }: { onDelete: () => Promise<void> }) {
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
  step,
  onBack,
  onDone,
  saving,
  error,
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
  // The setup step, shown the first time only (when coming from "My wallet" there's no step).
  step?: number;
  // Only the first time: back to "What do you want back?".
  onBack?: () => void;
  onDone: () => void;
  saving: boolean;
  error: string | null;
}) {
  const [query, setQuery] = useState("");
  // The card added last, so it can be undone, and asked about if it has an intro offer.
  const [lastAdded, setLastAdded] = useState<{ card: Card; before: string[]; replaced?: Card } | null>(null);
  // Told to screen readers too, e.g. "Removed Monzo Flex."
  const [notice, setNotice] = useState("");
  const results = searchCards(cards, issuers, query);
  const count = walletIds.length;

  const add = (card: Card) => {
    const { walletIds: next, replaced } = addToWallet(cards, walletIds, card.id);
    setLastAdded({ card, before: walletIds, replaced });
    setNotice("");
    onChange(next);
  };
  const undo = () => {
    if (!lastAdded) return;
    setNotice(`Removed ${lastAdded.card.name}.`);
    onChange(lastAdded.before);
    onOpenedOnChange(lastAdded.card.id, undefined);
    setLastAdded(null);
  };
  const justAdded = lastAdded && walletIds.includes(lastAdded.card.id) ? lastAdded : null;

  return (
    <Shell step={step}>
      <section className="screen cards-screen">
        <div className="eyebrow">Add your cards</div>
        <h1>Which cards do you have?</h1>
        <p className="intro">Search for each card you pay with. You can change them later in My wallet.</p>
        {step && (
          <p className="privacy-note">
            <Icon name="lock" size={13} /> Everything you enter stays on this device. Nothing is sent anywhere.
          </p>
        )}

        <div className="wallet-panel">
          <div className="field card-search">
            <label htmlFor="card-search">Search your bank or card</label>
            <div className="input-wrap">
              <Icon name="search" size={19} />
              <input
                id="card-search"
                type="search"
                autoComplete="off"
                maxLength={60}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setNotice("");
                }}
                placeholder="e.g. Amex, NatWest, Revolut"
              />
            </div>
          </div>

          {justAdded && (
            <div className="just-added">
              <p role="status">
                <Icon name="check" size={15} />{" "}
                {justAdded.replaced
                  ? `Switched from ${justAdded.replaced.name} to ${justAdded.card.name}.`
                  : `Added ${justAdded.card.name}.`}
                <button type="button" className="undo-button" onClick={undo}>
                  Undo
                </button>
              </p>
              {hasIntroOffer(justAdded.card) && (
                <CardDateField
                  key={justAdded.card.id}
                  card={justAdded.card}
                  value={openedOn[justAdded.card.id]}
                  today={today}
                  onChange={(date) => onOpenedOnChange(justAdded.card.id, date)}
                />
              )}
            </div>
          )}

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

        <div className="done-bar">
          <p className="done-count" role="status">
            {count === 0 ? "No cards added yet" : `${count} ${count === 1 ? "card" : "cards"} added`}
          </p>
          <div className="actions setup-actions">
            {onBack && (
              <button type="button" className="secondary-button" onClick={onBack}>
                <Icon name="back" size={17} /> Back
              </button>
            )}
            <button type="button" className="primary-button" onClick={onDone} disabled={count === 0 || saving}>
              {saving ? "Saving…" : "Done"} <Icon name="check" size={17} />
            </button>
          </div>
        </div>
      </section>
    </Shell>
  );
}
