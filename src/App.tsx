import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { searchCards, WALLET_CARDS, type Bank, type WalletCard } from "./cardSearch.ts";

type Goal = "value" | "cash" | "points";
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

const SETUP_KEY = "which-card-setup";
const PAYMENTS_KEY = "which-card-payments";

// Plain-language reward goals. "Money back" comes first and is the default: most people
// don't plan to spend points on flights, and every kind of points here mostly ends up as Avios.
const goals: { id: Goal; title: string; description: string }[] = [
  {
    id: "cash",
    title: "Money back",
    description:
      "Cash off your shopping, bills and travel. Best if you're not planning to use points for flights.",
  },
  {
    id: "value",
    title: "Money or points, whichever is worth more",
    description: "Points can be swapped for flights and hotels. We count them at about 1p each.",
  },
  {
    id: "points",
    title: "I'm saving up for flights",
    description:
      "We'll favour cards that earn Avios (British Airways points), or points that turn into them.",
  },
];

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

const iconPaths = {
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5m6 6-6-6 6-6",
  check: "m5 12 4 4L19 6",
  chevron: "m9 18 6-6-6-6",
  search: "m21 21-4.35-4.35m2.35-5.65a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  globe:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0c2.2-2.46 3.33-5.46 3.38-9C15.33 8.46 14.2 5.46 12 3m0 18c-2.2-2.46-3.33-5.46-3.38-9C8.67 8.46 9.8 5.46 12 3M3.6 9h16.8M3.6 15h16.8",
  card: "M3 7h18v11H3V7Zm0 4h18M7 15h3",
  spark:
    "m12 3 1.2 4.1a5 5 0 0 0 3.4 3.4l4.1 1.2-4.1 1.2a5 5 0 0 0-3.4 3.4L12 20.4l-1.2-4.1a5 5 0 0 0-3.4-3.4l-4.1-1.2 4.1-1.2a5 5 0 0 0 3.4-3.4L12 3Z",
};

function Icon({ name, size = 20 }: { name: keyof typeof iconPaths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

function Logo() {
  return (
    <div className="logo" aria-label="Which card?">
      <span className="logo-mark">
        <Icon name="card" size={19} />
      </span>
      <span>Which card?</span>
    </div>
  );
}

function Shell({ step, children }: { step?: number; children: ReactNode }) {
  return (
    <main className="app-shell">
      <header className="topbar">
        <Logo />
        {step && (
          <div className="step-marker" aria-label={`Setup step ${step} of 2`}>
            <span className={step >= 1 ? "active" : ""} />
            <span className={step >= 2 ? "active" : ""} />
            <b>{step}/2</b>
          </div>
        )}
      </header>
      {children}
      <footer>Rewards estimates are for guidance only.</footer>
    </main>
  );
}

function GoalScreen({
  selected,
  onSelect,
  onNext,
  onCancel,
  canCancel,
}: {
  selected: Goal;
  onSelect: (goal: Goal) => void;
  onNext: () => void;
  onCancel: () => void;
  canCancel: boolean;
}) {
  return (
    <Shell step={1}>
      <section className="screen goal-screen">
        <div className="eyebrow">Set up your wallet</div>
        <h1>What do you want back from your cards?</h1>
        <p className="intro">
          Whatever you pick, we still find the best card for each thing you buy. You can change this any time.
        </p>
        <div className="goal-grid" role="radiogroup" aria-label="Rewards preference">
          {goals.map((goal, index) => (
            <button
              className={`goal-card ${selected === goal.id ? "selected" : ""}`}
              key={goal.id}
              role="radio"
              aria-checked={selected === goal.id}
              onClick={() => onSelect(goal.id)}
            >
              <span className="goal-number">0{index + 1}</span>
              <span className="selection-dot">
                <Icon name="check" size={14} />
              </span>
              <strong>{goal.title}</strong>
              <span>{goal.description}</span>
            </button>
          ))}
        </div>
        <div className="actions centered">
          {canCancel && (
            <button className="text-button" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="primary-button" onClick={onNext}>
            Next <Icon name="arrow" size={18} />
          </button>
        </div>
      </section>
    </Shell>
  );
}

const BRAND_MARKS: Record<Bank, { monogram: string; className: string }> = {
  "American Express": { monogram: "A", className: "amex" },
  NatWest: { monogram: "N", className: "natwest" },
  Revolut: { monogram: "R", className: "revolut" },
};

function BrandMark({ bank }: { bank: Bank }) {
  const mark = BRAND_MARKS[bank];
  return (
    <span className={`brand-mark ${mark.className}`} aria-hidden="true">
      {mark.monogram}
    </span>
  );
}

// The wallet ids of the cards in a setup, in the order they were added (the Revolut plan last).
function walletIds(setup: Setup): string[] {
  return setup.revolut === "none" ? [...setup.cards] : [...setup.cards, `revolut-${setup.revolut}`];
}

function CardsScreen({
  setup,
  onChange,
  onBack,
  onCancel,
  onSave,
  canCancel,
}: {
  setup: Setup;
  onChange: (setup: Setup) => void;
  onBack: () => void;
  onCancel: () => void;
  onSave: () => void;
  canCancel: boolean;
}) {
  const [query, setQuery] = useState("");
  // Told to screen readers too, e.g. "Switched from Revolut Plus to Revolut Metal."
  const [notice, setNotice] = useState("");
  const added = walletIds(setup)
    .map((id) => WALLET_CARDS.find((card) => card.id === id))
    .filter((card): card is WalletCard => card !== undefined);
  const isAdded = (card: WalletCard) => added.some((a) => a.id === card.id);
  const results = searchCards(query);

  const add = (card: WalletCard) => {
    if (card.plan) {
      const previous = added.find((a) => a.plan);
      setNotice(previous ? `Switched from ${previous.name} to ${card.name}.` : `Added ${card.name}.`);
      onChange({ ...setup, revolut: card.plan as RevolutPlan });
    } else {
      setNotice(`Added ${card.name}.`);
      onChange({ ...setup, cards: [...setup.cards, card.id as Exclude<CardId, "revolut">] });
    }
  };
  const remove = (card: WalletCard) => {
    setNotice(`Removed ${card.name}.`);
    onChange(
      card.plan
        ? { ...setup, revolut: "none" }
        : { ...setup, cards: setup.cards.filter((id) => id !== card.id) },
    );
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
          {added.length === 0 ? (
            <p className="wallet-empty">No cards yet. Search below to add one.</p>
          ) : (
            <ul className="wallet-list" aria-labelledby="your-cards-label">
              {added.map((card) => (
                <li className="wallet-row" key={card.id}>
                  <BrandMark bank={card.bank} />
                  <span className="wallet-name">
                    <strong>{card.name}</strong>
                    <small>{card.kind}</small>
                  </span>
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
                    <BrandMark bank={card.bank} />
                    <span className="wallet-name">
                      <strong>{card.name}</strong>
                      <small>{card.plan ? `${card.kind} · plan` : card.kind}</small>
                    </span>
                    {isAdded(card) ? (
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
        </div>

        <div className="actions setup-actions">
          <button className="secondary-button" onClick={onBack}>
            <Icon name="back" size={17} /> Back
          </button>
          {canCancel && (
            <button className="text-button" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="primary-button" onClick={onSave} disabled={added.length === 0}>
            Save setup <Icon name="check" size={17} />
          </button>
        </div>
      </section>
    </Shell>
  );
}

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

function loadSetup(): Setup | null {
  try {
    const value = localStorage.getItem(SETUP_KEY);
    return value ? (JSON.parse(value) as Setup) : null;
  } catch {
    return null;
  }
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

export default function App() {
  const storedSetup = useMemo(loadSetup, []);
  const [screen, setScreen] = useState<Screen>(storedSetup ? "finder" : "goal");
  const [hasSavedSetup, setHasSavedSetup] = useState(Boolean(storedSetup));
  const [setup, setSetup] = useState<Setup>(
    storedSetup ?? { goal: "cash", cards: [], revolut: "none" },
  );
  const [payment, setPayment] = useState<PaymentInput | null>(null);
  const [recent, setRecent] = useState<string[]>(loadRecent);

  useEffect(() => {
    document.title = "Which card?";
  }, []);

  const cancelSetup = () => setScreen("finder");
  const saveSetup = () => {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    setHasSavedSetup(true);
    setScreen("finder");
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

  if (screen === "goal") {
    return (
      <GoalScreen
        selected={setup.goal}
        onSelect={(goal) => setSetup({ ...setup, goal })}
        onNext={() => setScreen("cards")}
        onCancel={cancelSetup}
        canCancel={hasSavedSetup}
      />
    );
  }
  if (screen === "cards") {
    return (
      <CardsScreen
        setup={setup}
        onChange={setSetup}
        onBack={() => setScreen("goal")}
        onCancel={cancelSetup}
        onSave={saveSetup}
        canCancel={hasSavedSetup}
      />
    );
  }
  if (screen === "results" && payment) {
    return (
      <ResultsScreen
        payment={payment}
        results={buildResults(setup, payment)}
        onBack={() => setScreen("finder")}
        onPaid={recordPayment}
      />
    );
  }
  return (
    <FinderScreen
      recent={recent}
      onSetup={() => setScreen("goal")}
      onFind={(input) => {
        setPayment(input);
        setScreen("results");
      }}
    />
  );
}
