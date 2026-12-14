// "Which card?": where the user is paying (a shop from the catalogue, or a category for one that isn't listed),
// how much, and whether it's in a foreign currency.

import { useRef, useState, type FormEvent } from "react";
import { CATEGORIES, type Category, type Pence, type Shop } from "../engine/types.ts";
import { CATEGORY_LABELS, parseAmount, searchShops } from "../till.ts";
import { Icon, Shell } from "./Shell.tsx";

// What the user asked about. `label` is how the place is shown on the results: the shop's name,
// the name they typed for a shop we don't know, or the category.
export interface PurchaseRequest {
  label: string;
  // Only set for a shop in the catalogue.
  shopId?: string;
  category: Category;
  amountPence: Pence;
  foreign: boolean;
}

// Lower case, letters and digits only, the same way the shop search compares names.
const normalise = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

// The shop whose name or alias is exactly what was typed, e.g. "tfl" -> Transport for London.
function exactShop(shops: Shop[], text: string): Shop | undefined {
  const typed = normalise(text);
  if (!typed) return undefined;
  return shops.find((shop) => [shop.name, ...shop.aliases].some((name) => normalise(name) === typed));
}

export function FinderScreen({
  shops,
  recentShops,
  onSetup,
  onFind,
}: {
  shops: Shop[];
  // Shops the user has paid at, most recent first.
  recentShops: Shop[];
  onSetup: () => void;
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

  const shop = exactShop(shops, merchant);
  const suggestions = showSuggestions ? searchShops(shops, merchant, 5) : [];
  const amountPence = parseAmount(amountText);
  const amountInvalid = amountText.trim() !== "" && amountPence === null;
  // A name we don't know needs a category, or the app would have to guess what kind of place it is.
  const unknownPlace = merchant.trim() !== "" && !shop && category === "";
  const valid = Boolean((shop || category !== "") && amountPence !== null);

  const typeMerchant = (text: string) => {
    setMerchant(text);
    setShowSuggestions(true);
    const match = exactShop(shops, text);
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

  const chooseShop = (chosen: Shop) => {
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
      label: shop?.name ?? (merchant.trim() || CATEGORY_LABELS[chosenCategory]),
      ...(shop && { shopId: shop.id }),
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
              />
            </div>
            {suggestions.length > 0 && (
              <div className="suggestions" role="list" aria-label="Shops">
                {suggestions.map((item) => (
                  <button
                    type="button"
                    role="listitem"
                    key={item.id}
                    // Keep focus in the search box, so its blur doesn't close the list before the tap lands.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseShop(item)}
                  >
                    <span>{item.name}</span>
                    <small>{CATEGORY_LABELS[item.category]}</small>
                  </button>
                ))}
              </div>
            )}
            {unknownPlace && suggestions.length === 0 && (
              <p className="field-hint">
                We don't know {merchant.trim()}. Choose a category below.
              </p>
            )}
          </div>
          {recentShops.length > 0 && (
            <div className="recent-row">
              <span>Recent</span>
              {recentShops.slice(0, 3).map((item) => (
                <button type="button" key={item.id} onClick={() => chooseShop(item)}>
                  {item.name}
                </button>
              ))}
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
                  onChange={(event) => setAmountText(event.target.value)}
                  placeholder="0.00"
                  aria-invalid={amountInvalid}
                  aria-describedby={amountInvalid ? "amount-error" : undefined}
                />
              </div>
              {amountInvalid && (
                <p className="field-error" id="amount-error">
                  Enter an amount like 12.50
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
        <button type="button" className="setup-link" onClick={onSetup}>
          <Icon name="card" size={16} /> Update card setup
        </button>
      </section>
    </Shell>
  );
}
