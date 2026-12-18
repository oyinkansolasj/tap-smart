// "Which card?": where the user is paying (a shop from the catalogue, one of the user's own places, or a
// category for one that isn't listed), how much, and whether it's in a foreign currency.

import { useRef, useState, type FormEvent } from "react";
import { CATEGORIES, type Category, type Pence, type Shop } from "../engine/types.ts";
import { CATEGORY_LABELS, MAX_AMOUNT_PENCE, normalise, parseAmount, searchShops } from "../till.ts";
import { Icon, Shell } from "./Shell.tsx";

// What the user asked about. `label` is how the place is shown on the results: the shop's name,
// the name they typed for a shop we don't know, or the category.
export interface PurchaseRequest {
  label: string;
  // Only set for a shop in the catalogue.
  shopId?: string;
  // The name typed for a place that isn't in the catalogue (so the app can remember it).
  placeName?: string;
  category: Category;
  amountPence: Pence;
  foreign: boolean;
}

// A place the user typed before, with the category they chose for it.
export interface OwnPlace {
  key: string;
  name: string;
  category: Category;
}

// Something in Recent: a catalogue shop or one of the user's own places.
export type RecentPlace = { shop: Shop } | { own: OwnPlace };

// Own places shown at most in the suggestions, above the catalogue shops.
const OWN_SUGGESTIONS = 3;

// The shop whose name or alias is exactly what was typed, e.g. "tfl" -> Transport for London.
function exactShop(shops: Shop[], text: string): Shop | undefined {
  const typed = normalise(text);
  if (!typed) return undefined;
  return shops.find((shop) => [shop.name, ...shop.aliases].some((name) => normalise(name) === typed));
}

function exactOwnPlace(places: OwnPlace[], text: string): OwnPlace | undefined {
  const typed = normalise(text);
  if (!typed) return undefined;
  return places.find((place) => normalise(place.name) === typed);
}

export function FinderScreen({
  shops,
  ownPlaces,
  recent,
  onForget,
  onOpenWallet,
  onOpenSavings,
  onFind,
}: {
  shops: Shop[];
  // Places the user typed before, most recently used first.
  ownPlaces: OwnPlace[];
  // Places the user looked up lately, most recent first.
  recent: RecentPlace[];
  // Forgets one of the user's own places.
  onForget: (key: string) => void;
  onOpenWallet: () => void;
  onOpenSavings: () => void;
  onFind: (request: PurchaseRequest) => void;
}) {
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  // True when the category was filled in from a shop, rather than chosen by the user.
  const [categoryFromShop, setCategoryFromShop] = useState(false);
  const [amountText, setAmountText] = useState("");
  const [foreign, setForeign] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  // A catalogue shop wins over an own place with the same name.
  const shop = exactShop(shops, merchant);
  const ownPlace = shop ? undefined : exactOwnPlace(ownPlaces, merchant);
  const ownSuggestions = showSuggestions ? searchShops(ownPlaces, merchant, OWN_SUGGESTIONS) : [];
  const shopSuggestions = showSuggestions ? searchShops(shops, merchant, 5 - ownSuggestions.length) : [];
  const suggestionCount = ownSuggestions.length + shopSuggestions.length;
  const amountPence = parseAmount(amountText);
  const amountInvalid = amountText.trim() !== "" && amountPence === null;
  // A real number that's just too big gets its own message.
  const amountTooBig = amountInvalid && Number(amountText.replace(/[£,\s]/g, "")) * 100 > MAX_AMOUNT_PENCE;
  // A name we don't know needs a category, or the app would have to guess what kind of place it is.
  const unknownPlace = merchant.trim() !== "" && !shop && category === "";
  const valid = Boolean((shop || category !== "") && amountPence !== null);

  const typeMerchant = (text: string) => {
    setMerchant(text);
    setShowSuggestions(true);
    const match = exactShop(shops, text) ?? exactOwnPlace(ownPlaces, text);
    if (match) {
      if (category === "" || categoryFromShop) {
        setCategory(match.category);
        setCategoryFromShop(true);
      }
    } else if (categoryFromShop) {
      // The shop that filled in the category is no longer the one typed.
      setCategory("");
      setCategoryFromShop(false);
    }
  };

  const choose = (chosen: Shop | OwnPlace) => {
    setMerchant(chosen.name);
    setCategory(chosen.category);
    setCategoryFromShop(true);
    setShowSuggestions(false);
    // Straight on to the amount, so a repeat visit is: tap the shop, type the amount.
    requestAnimationFrame(() => amountRef.current?.focus());
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || amountPence === null) return;
    const chosenCategory = category === "" ? shop!.category : category;
    onFind({
      label: shop?.name ?? ownPlace?.name ?? (merchant.trim() || CATEGORY_LABELS[chosenCategory]),
      ...(shop && { shopId: shop.id }),
      ...(!shop && merchant.trim() !== "" && { placeName: ownPlace?.name ?? merchant.trim() }),
      category: chosenCategory,
      amountPence,
      foreign,
    });
  };

  return (
    <Shell>
      <section className="screen finder-screen">
        <div className="finder-heading">
          <div className="eyebrow">Make every payment count</div>
          <h1>Which card?</h1>
          <p className="intro">See which card in your wallet gives you the most back.</p>
        </div>
        <form className="finder-card" onSubmit={submit}>
          <div className="field search-field">
            <label htmlFor="merchant">Where are you paying?</label>
            <div className="input-wrap">
              <Icon name="search" size={19} />
              <input
                id="merchant"
                value={merchant}
                onChange={(event) => typeMerchant(event.target.value)}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setShowSuggestions(false)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setShowSuggestions(false);
                }}
                placeholder="Search for a shop"
                autoComplete="off"
                maxLength={60}
              />
            </div>
            {suggestionCount > 0 && (
              // Buttons here keep focus in the search box (mousedown), so its blur doesn't close the list
              // before the tap lands.
              <ul className="suggestions" aria-label="Shops">
                {ownSuggestions.map((place) => (
                  <li key={place.key} className="own-place">
                    <button
                      type="button"
                      className="suggestion"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(place)}
                    >
                      <span>{place.name}</span>
                      <small>{CATEGORY_LABELS[place.category]} · Yours</small>
                    </button>
                    <button
                      type="button"
                      className="forget-button"
                      aria-label={`Forget ${place.name}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onForget(place.key)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
                {shopSuggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="suggestion"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(item)}
                    >
                      <span>{item.name}</span>
                      <small>{CATEGORY_LABELS[item.category]}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {unknownPlace && suggestionCount === 0 && (
              <p className="field-hint">
                We don't know {merchant.trim()}. Choose a category below.
              </p>
            )}
          </div>
          {/* Hidden while the suggestions are open: they already show what's being searched for. */}
          {recent.length > 0 && suggestionCount === 0 && (
            <div className="recent-row">
              <span>Recent</span>
              {recent.slice(0, 3).map((item) => {
                const place = "shop" in item ? item.shop : item.own;
                return (
                  <button
                    type="button"
                    key={"shop" in item ? item.shop.id : item.own.key}
                    // Long names are cut short with "…" on screen; the full name shows on hover.
                    title={place.name}
                    onClick={() => choose(place)}
                  >
                    {place.name}
                  </button>
                );
              })}
            </div>
          )}
          <div className="divider">
            <span>Not listed? Choose a category</span>
          </div>
          <div className="two-fields">
            <div className="field">
              <label htmlFor="category">Category</label>
              <div className="select-wrap">
                <select
                  id="category"
                  value={category}
                  onChange={(event) => {
                    setCategory(event.target.value as Category | "");
                    setCategoryFromShop(false);
                  }}
                >
                  <option value="">Select category</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
                <Icon name="chevron" size={16} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="amount">Amount</label>
              <div className="amount-wrap">
                <span>£</span>
                <input
                  id="amount"
                  ref={amountRef}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  maxLength={15}
                  onChange={(event) => setAmountText(event.target.value)}
                  placeholder="0.00"
                  aria-invalid={amountInvalid}
                  aria-describedby={amountInvalid ? "amount-error" : undefined}
                />
              </div>
              {amountInvalid && (
                <p className="field-error" id="amount-error">
                  {amountTooBig ? "Enter an amount up to £1,000,000" : "Enter an amount like 12.50"}
                </p>
              )}
            </div>
          </div>
          <label className="foreign-choice">
            <input type="checkbox" checked={foreign} onChange={(e) => setForeign(e.target.checked)} />
            <span className="control checkbox">{foreign && <Icon name="check" size={12} />}</span>
            <span className="foreign-icon">
              <Icon name="globe" size={18} />
            </span>
            <span>
              <strong>Paying in a foreign currency</strong>
              <small>We’ll include any foreign transaction fees.</small>
            </span>
          </label>
          <button type="submit" className="primary-button find-button" disabled={!valid}>
            Find best card <Icon name="arrow" size={18} />
          </button>
        </form>
        <div className="finder-links">
          <button type="button" className="setup-link" onClick={onOpenWallet}>
            <Icon name="card" size={16} /> My wallet
          </button>
          <button type="button" className="setup-link" onClick={onOpenSavings}>
            <Icon name="spark" size={16} /> My savings
          </button>
        </div>
      </section>
    </Shell>
  );
}
