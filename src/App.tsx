// Loads the card catalogue and the user's saved setup, then shows the screens:
// no cards saved yet -> setup (goal, then cards); otherwise -> "where are you paying?" -> results.

import { useEffect, useState, type FormEvent } from "react";
import { CatalogueContext } from "./catalogueContext.ts";
import { CardsScreen } from "./components/CardsScreen.tsx";
import { GoalScreen } from "./components/GoalScreen.tsx";
import { Icon, Shell } from "./components/Shell.tsx";
import { fetchCatalogue } from "./catalogue.ts";
import { getPreferences, listCards, saveSetup } from "./db/db.ts";
import type { Catalogue, UserPreferences } from "./engine/types.ts";
import { choiceFor, goalFor, type GoalChoice } from "./goals.ts";

type Screen = "goal" | "cards" | "finder" | "results";
type Category = "groceries" | "dining" | "travel" | "transport" | "general";
type CardId =
  | "ba-amex"
  | "amex-cashback"
  | "amex-gold"
  | "natwest-credit"
  | "natwest-account"
  | "revolut";
type RevolutPlan = "none" | "standard" | "plus" | "premium" | "metal" | "ultra";

// TEMPORARY until step 3c: the results screen still uses the Figma mock-up's made-up rates below,
// which use their own card ids. mockSetup() turns the real setup into that shape. All of it goes in 3c.
type Goal = "value" | "cash" | "points";
type Setup = {
  goal: Goal;
  cards: Exclude<CardId, "revolut">[];
  revolut: RevolutPlan;
};

type PaymentInput = {
  merchant: string;
  category: Category;
  amount: number;
  foreign: boolean;
};

type Result = {
  id: CardId;
  name: string;
  shortName: string;
  issuer: string;
  reward: number;
  rewardLabel: string;
  why: string;
  fee: number;
  color: string;
};

const PAYMENTS_KEY = "which-card-payments";

const merchants: { name: string; category: Category }[] = [
  { name: "Tesco", category: "groceries" },
  { name: "Sainsbury’s", category: "groceries" },
  { name: "Waitrose", category: "groceries" },
  { name: "M&S", category: "groceries" },
  { name: "Amazon", category: "general" },
  { name: "British Airways", category: "travel" },
  { name: "Uber", category: "transport" },
  { name: "Pret A Manger", category: "dining" },
  { name: "Deliveroo", category: "dining" },
];

const cardNames: Record<Exclude<CardId, "revolut">, string> = {
  "ba-amex": "BA Amex",
  "amex-cashback": "Amex Platinum Cashback Everyday",
  "amex-gold": "Amex Preferred Rewards Gold",
  "natwest-credit": "NatWest Reward Credit Card",
  "natwest-account": "NatWest Reward Current Account",
};

const rewardRates: Record<
  CardId,
  { base: number; foreignFee: number; categories?: Partial<Record<Category, number>> }
> = {
  "ba-amex": { base: 0.01, foreignFee: 0.0299 },
  "amex-cashback": { base: 0.0075, foreignFee: 0.0299 },
  "amex-gold": { base: 0.01, foreignFee: 0.0299, categories: { travel: 0.02 } },
  "natwest-credit": { base: 0.0025, foreignFee: 0.0299, categories: { groceries: 0.01 } },
  "natwest-account": { base: 0.01, foreignFee: 0, categories: { dining: 0.015 } },
  revolut: { base: 0.004, foreignFee: 0, categories: { travel: 0.006 } },
};

function FinderScreen({
  recent,
  onSetup,
  onFind,
}: {
  recent: string[];
  onSetup: () => void;
  onFind: (input: PaymentInput) => void;
}) {
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [amount, setAmount] = useState("");
  const [foreign, setForeign] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const suggestions = merchants
    .filter((item) => item.name.toLowerCase().includes(merchant.trim().toLowerCase()))
    .slice(0, 4);
  const valid = Boolean((merchant.trim() || category) && Number(amount) > 0);

  const chooseMerchant = (name: string) => {
    const match = merchants.find((item) => item.name === name);
    setMerchant(name);
    if (match) setCategory(match.category);
    setShowSuggestions(false);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const matchedCategory = merchants.find(
      (item) => item.name.toLowerCase() === merchant.trim().toLowerCase(),
    )?.category;
    onFind({
      merchant: merchant.trim() || "Category purchase",
      category: category || matchedCategory || "general",
      amount: Number(amount),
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
                onChange={(event) => {
                  setMerchant(event.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                placeholder="Search for a shop"
                autoComplete="off"
              />
            </div>
            {showSuggestions && merchant && suggestions.length > 0 && (
              <div className="suggestions">
                {suggestions.map((item) => (
                  <button type="button" key={item.name} onClick={() => chooseMerchant(item.name)}>
                    <span>{item.name}</span>
                    <small>{item.category}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          {recent.length > 0 && (
            <div className="recent-row">
              <span>Recent</span>
              {recent.slice(0, 3).map((item) => (
                <button type="button" key={item} onClick={() => chooseMerchant(item)}>
                  {item}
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
                  onChange={(event) => setCategory(event.target.value as Category)}
                >
                  <option value="">Select category</option>
                  <option value="groceries">Groceries</option>
                  <option value="dining">Dining</option>
                  <option value="travel">Travel</option>
                  <option value="transport">Transport</option>
                  <option value="general">Everything else</option>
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
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>
          </div>
          <label className="foreign-choice">
            <input
              type="checkbox"
              checked={foreign}
              onChange={(e) => setForeign(e.target.checked)}
            />
            <span className="control checkbox">{foreign && <Icon name="check" size={12} />}</span>
            <span className="foreign-icon">
              <Icon name="globe" size={18} />
            </span>
            <span>
              <strong>Paying in a foreign currency</strong>
              <small>We’ll include any foreign transaction fees.</small>
            </span>
          </label>
          <button className="primary-button find-button" disabled={!valid}>
            Find best card <Icon name="arrow" size={18} />
          </button>
        </form>
        <button className="setup-link" onClick={onSetup}>
          <Icon name="card" size={16} /> Update card setup
        </button>
      </section>
    </Shell>
  );
}

function ResultsScreen({
  payment,
  results,
  onBack,
  onPaid,
}: {
  payment: PaymentInput;
  results: Result[];
  onBack: () => void;
  onPaid: (result: Result) => void;
}) {
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <Shell>
      <section className="screen results-screen">
        <div className="results-heading">
          <div>
            <div className="eyebrow">Your recommendation</div>
            <h1>Best card</h1>
          </div>
          <div className="payment-summary">
            <span>{payment.merchant}</span>
            <strong>£{payment.amount.toFixed(2)}</strong>
          </div>
        </div>
        <div className="result-list">
          {results.map((result, index) => (
            <article className={`result-card ${index === 0 ? "winner" : ""}`} key={result.id}>
              {index === 0 && (
                <div className="best-label">
                  <Icon name="spark" size={13} /> Best value
                </div>
              )}
              <div className="rank">{index + 1}</div>
              <div
                className="mini-card"
                style={{ "--card-color": result.color } as React.CSSProperties}
              >
                <span>{result.issuer}</span>
                <b>{result.shortName}</b>
                <i>•••• 2048</i>
              </div>
              <div className="result-info">
                <h2>{result.name}</h2>
                <p>
                  <b>Why:</b> {result.why}
                </p>
                <a href="#terms" onClick={(event) => event.preventDefault()}>
                  Terms apply
                </a>
                {payment.foreign && result.fee > 0 && (
                  <span className="fee-warning">Includes £{result.fee.toFixed(2)} foreign fee</span>
                )}
              </div>
              <div className="reward">
                <small>Reward value</small>
                <strong>£{result.reward.toFixed(2)}</strong>
                <span>{result.rewardLabel}</span>
              </div>
              <button
                className={saved === result.id ? "paid-button saved" : "paid-button"}
                onClick={() => {
                  onPaid(result);
                  setSaved(result.id);
                }}
              >
                {saved === result.id ? (
                  <>
                    <Icon name="check" size={16} /> Saved
                  </>
                ) : (
                  "Paid with this"
                )}
              </button>
            </article>
          ))}
        </div>
        <button className="secondary-button new-payment" onClick={onBack}>
          <Icon name="back" size={17} /> New payment
        </button>
      </section>
    </Shell>
  );
}

function buildResults(setup: Setup, payment: PaymentInput): Result[] {
  const ids: CardId[] = [...setup.cards];
  if (setup.revolut !== "none") ids.push("revolut");
  return ids
    .map((id) => {
      const terms = rewardRates[id];
      const rate = terms.categories?.[payment.category] ?? terms.base;
      const grossReward = payment.amount * rate;
      const fee = payment.foreign ? payment.amount * terms.foreignFee : 0;
      const cashReward =
        setup.goal === "cash" && ["ba-amex", "amex-gold"].includes(id) ? 0 : grossReward;
      const reward = Math.max(0, cashReward - fee);
      const isPoints = ["ba-amex", "amex-gold"].includes(id);
      const names: Record<CardId, string> = {
        ...cardNames,
        revolut: `Revolut ${setup.revolut[0].toUpperCase() + setup.revolut.slice(1)}`,
      };
      const issuer =
        id.startsWith("amex") || id === "ba-amex"
          ? "AMEX"
          : id.startsWith("natwest")
            ? "NATWEST"
            : "REVOLUT";
      return {
        id,
        name: names[id],
        shortName:
          id === "revolut" ? setup.revolut.toUpperCase() : id.includes("gold") ? "GOLD" : "REWARDS",
        issuer,
        reward,
        fee,
        rewardLabel:
          isPoints && setup.goal !== "cash"
            ? `${Math.round(payment.amount * (id === "amex-gold" && payment.category === "travel" ? 2 : 1))} points`
            : `${(rate * 100).toFixed(rate * 100 < 1 ? 2 : 1)}% back`,
        why:
          rate > terms.base
            ? `This card earns an enhanced rate on ${payment.category}.`
            : fee > grossReward
              ? "The foreign transaction fee outweighs the rewards on this purchase."
              : "A strong everyday return for this purchase.",
        color:
          id === "amex-gold"
            ? "#b79654"
            : id.startsWith("amex") || id === "ba-amex"
              ? "#286a79"
              : id.startsWith("natwest")
                ? "#564088"
                : "#202328",
      };
    })
    .sort((a, b) => b.reward - a.reward);
}

function loadRecent(): string[] {
  try {
    const value = localStorage.getItem(PAYMENTS_KEY);
    if (!value) return [];
    const payments = JSON.parse(value) as { merchant: string }[];
    return [...new Set(payments.map((payment) => payment.merchant))];
  } catch {
    return [];
  }
}

// TEMPORARY until step 3c: the mock-up's ids for the catalogue's cards.
const MOCK_IDS: Record<string, Exclude<CardId, "revolut">> = {
  "amex-british-airways": "ba-amex",
  "amex-platinum-cashback-everyday": "amex-cashback",
  "amex-preferred-rewards-gold": "amex-gold",
  "natwest-reward-credit": "natwest-credit",
  "natwest-reward-debit": "natwest-account",
};

function mockSetup(walletIds: string[], goal: GoalChoice): Setup {
  const plan = walletIds.find((id) => id.startsWith("revolut-"))?.slice("revolut-".length);
  return {
    goal: goal === "flights" ? "points" : goal,
    cards: walletIds.flatMap((id) => (MOCK_IDS[id] ? [MOCK_IDS[id]] : [])),
    revolut: (plan as RevolutPlan | undefined) ?? "none",
  };
}

type Saved = { catalogue: Catalogue; walletIds: string[]; preferences: UserPreferences };
type Draft = { goal: GoalChoice; walletIds: string[] };

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; saved: Saved };

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function App() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [screen, setScreen] = useState<Screen>("goal");
  // The setup being edited. It only replaces the saved setup when "Save setup" works.
  const [draft, setDraft] = useState<Draft>({ goal: "cash", walletIds: [] });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentInput | null>(null);
  const [recent, setRecent] = useState<string[]>(loadRecent);

  useEffect(() => {
    document.title = "Which card?";
    let cancelled = false;
    Promise.all([fetchCatalogue(), listCards(), getPreferences()])
      .then(([catalogue, cards, preferences]) => {
        if (cancelled) return;
        // Ignore saved cards that are no longer in the catalogue, so ranking never sees an unknown card.
        const walletIds = cards.map((c) => c.cardId).filter((id) => catalogue.cards.some((c) => c.id === id));
        setState({ status: "ready", saved: { catalogue, walletIds, preferences } });
        setDraft({ goal: choiceFor(preferences.goal), walletIds });
        setScreen(walletIds.length > 0 ? "finder" : "goal");
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: "error", message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <Shell>
        <section className="screen">
          <p className="intro" role="status">
            Loading your cards…
          </p>
        </section>
      </Shell>
    );
  }

  if (state.status === "error") {
    return (
      <Shell>
        <section className="screen">
          <h1>Something went wrong</h1>
          <p className="intro" role="alert">
            {state.message}
          </p>
          <div className="actions centered">
            <button type="button" className="primary-button" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </section>
      </Shell>
    );
  }

  const { saved } = state;
  const hasSavedSetup = saved.walletIds.length > 0;

  const openSetup = () => {
    setDraft({ goal: choiceFor(saved.preferences.goal), walletIds: saved.walletIds });
    setSaveError(null);
    setScreen("goal");
  };
  const cancelSetup = () => setScreen("finder");
  const save = async () => {
    // Keep the user's own point values; only the goal comes from this screen.
    const preferences: UserPreferences = { ...saved.preferences, goal: goalFor(draft.goal) };
    setSaving(true);
    setSaveError(null);
    try {
      await saveSetup(draft.walletIds, preferences);
      setState({ status: "ready", saved: { ...saved, walletIds: draft.walletIds, preferences } });
      setScreen("finder");
    } catch {
      setSaveError(
        "Your setup could not be saved on this device. Check the browser is not in private mode, then try again.",
      );
    } finally {
      setSaving(false);
    }
  };
  const recordPayment = (result: Result) => {
    if (!payment) return;
    const stored = localStorage.getItem(PAYMENTS_KEY);
    const payments = stored ? JSON.parse(stored) : [];
    const next = [
      { ...payment, card: result.id, date: new Date().toISOString() },
      ...payments,
    ].slice(0, 20);
    localStorage.setItem(PAYMENTS_KEY, JSON.stringify(next));
    setRecent([...new Set(next.map((item: { merchant: string }) => item.merchant))]);
  };

  let page;
  if (screen === "goal") {
    page = (
      <GoalScreen
        selected={draft.goal}
        onSelect={(goal) => setDraft({ ...draft, goal })}
        onNext={() => setScreen("cards")}
        onCancel={cancelSetup}
        canCancel={hasSavedSetup}
      />
    );
  } else if (screen === "cards") {
    page = (
      <CardsScreen
        cards={saved.catalogue.cards}
        walletIds={draft.walletIds}
        onChange={(walletIds) => setDraft({ ...draft, walletIds })}
        onBack={() => setScreen("goal")}
        onCancel={cancelSetup}
        onSave={save}
        canCancel={hasSavedSetup}
        saving={saving}
        error={saveError}
      />
    );
  } else if (screen === "results" && payment) {
    page = (
      <ResultsScreen
        payment={payment}
        results={buildResults(mockSetup(saved.walletIds, choiceFor(saved.preferences.goal)), payment)}
        onBack={() => setScreen("finder")}
        onPaid={recordPayment}
      />
    );
  } else {
    page = (
      <FinderScreen
        recent={recent}
        onSetup={openSetup}
        onFind={(input) => {
          setPayment(input);
          setScreen("results");
        }}
      />
    );
  }
  return <CatalogueContext.Provider value={saved.catalogue}>{page}</CatalogueContext.Provider>;
}
