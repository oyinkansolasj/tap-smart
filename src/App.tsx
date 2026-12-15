// Loads the card catalogue and the user's saved setup, then shows the screens:
// no cards saved yet -> setup (goal, then cards); otherwise -> "Which card?" -> "Best card".

import { useEffect, useState } from "react";
import { CatalogueContext } from "./catalogueContext.ts";
import { fetchCatalogue } from "./catalogue.ts";
import { CardsScreen } from "./components/CardsScreen.tsx";
import { FinderScreen, type PurchaseRequest } from "./components/FinderScreen.tsx";
import { GoalScreen } from "./components/GoalScreen.tsx";
import { ResultsScreen } from "./components/ResultsScreen.tsx";
import { Shell } from "./components/Shell.tsx";
import { getPreferences, listCards, logPurchase, recentShopIds, saveSetup } from "./db/db.ts";
import { rank } from "./engine/rank.ts";
import type { Catalogue, IsoDate, RankedCard, Shop, UserCard, UserPreferences } from "./engine/types.ts";
import { choiceFor, goalFor, type GoalChoice } from "./goals.ts";
import { todayLocal } from "./till.ts";

type Screen = "goal" | "cards" | "finder" | "results";

// What's saved on the device. userCards only holds cards that are in the catalogue.
type Saved = { catalogue: Catalogue; userCards: UserCard[]; preferences: UserPreferences };
// The setup being edited. It only replaces the saved setup when "Save setup" works.
// openedOn: when the user got each card, by card id (only asked for cards with an intro offer).
type Draft = { goal: GoalChoice; walletIds: string[]; openedOn: Record<string, IsoDate> };
// One purchase and its ranked cards. Ranked once, when "Find best card" is pressed.
type Ranking = { request: PurchaseRequest; date: string; results: RankedCard[] };

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; saved: Saved };

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Saved cards that are no longer in the catalogue are ignored, so rank() never sees an unknown card.
const inCatalogue = (catalogue: Catalogue, cards: UserCard[]) =>
  cards.filter((card) => catalogue.cards.some((c) => c.id === card.cardId));

const shopsFor = (catalogue: Catalogue, ids: string[]) =>
  ids.flatMap((id) => catalogue.shops.filter((shop) => shop.id === id));

// The setup screens, filled in from what's saved.
const draftFrom = ({ preferences, userCards }: Pick<Saved, "preferences" | "userCards">): Draft => ({
  goal: choiceFor(preferences.goal),
  walletIds: userCards.map((c) => c.cardId),
  openedOn: Object.fromEntries(userCards.flatMap((c) => (c.openedOn ? [[c.cardId, c.openedOn]] : []))),
});

export default function App() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [screen, setScreen] = useState<Screen>("goal");
  const [draft, setDraft] = useState<Draft>({ goal: "cash", walletIds: [], openedOn: {} });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  // Shops the user has paid at, most recent first.
  const [recentShops, setRecentShops] = useState<Shop[]>([]);

  useEffect(() => {
    document.title = "Which card?";
    let cancelled = false;
    Promise.all([fetchCatalogue(), listCards(), getPreferences(), recentShopIds()])
      .then(([catalogue, cards, preferences, shopIds]) => {
        if (cancelled) return;
        const userCards = inCatalogue(catalogue, cards);
        setState({ status: "ready", saved: { catalogue, userCards, preferences } });
        setRecentShops(shopsFor(catalogue, shopIds));
        setDraft(draftFrom({ preferences, userCards }));
        setScreen(userCards.length > 0 ? "finder" : "goal");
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
  const { catalogue } = saved;
  const hasSavedSetup = saved.userCards.length > 0;

  const openSetup = () => {
    setDraft(draftFrom(saved));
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
      await saveSetup(
        draft.walletIds.map((cardId) => ({ cardId, openedOn: draft.openedOn[cardId] })),
        preferences,
      );
      // Read the cards back, so cards that were kept still have their details (opening date, spend so far).
      const userCards = inCatalogue(catalogue, await listCards());
      setState({ status: "ready", saved: { ...saved, userCards, preferences } });
      setScreen("finder");
    } catch {
      setSaveError(
        "Your setup could not be saved on this device. Check the browser is not in private mode, then try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const find = (request: PurchaseRequest) => {
    const date = todayLocal();
    const results = rank({
      catalogue,
      purchase: {
        amountPence: request.amountPence,
        shopId: request.shopId,
        category: request.category,
        foreignCurrency: request.foreign,
        date,
      },
      userCards: saved.userCards,
      preferences: saved.preferences,
    });
    setRanking({ request, date, results });
    setScreen("results");
  };

  const paidWith = async ({ request, date }: Ranking, result: RankedCard) => {
    await logPurchase({
      date,
      amountPence: request.amountPence,
      ...(request.shopId && { shopId: request.shopId }),
      category: request.category,
      foreignCurrency: request.foreign,
      cardId: result.cardId,
      ruleId: result.ruleId,
      currencyId: result.currencyId,
      rewardUnits: result.rewardUnits,
      valuePence: result.valuePence,
    });
    // The purchase is saved; if Recent can't be refreshed, it will be next time the app opens.
    recentShopIds()
      .then((ids) => setRecentShops(shopsFor(catalogue, ids)))
      .catch(() => {});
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
        cards={catalogue.cards}
        walletIds={draft.walletIds}
        onChange={(walletIds) => setDraft({ ...draft, walletIds })}
        openedOn={draft.openedOn}
        onOpenedOnChange={(cardId, date) => {
          const openedOn = { ...draft.openedOn };
          if (date) openedOn[cardId] = date;
          else delete openedOn[cardId];
          setDraft({ ...draft, openedOn });
        }}
        onBack={() => setScreen("goal")}
        onCancel={cancelSetup}
        onSave={save}
        canCancel={hasSavedSetup}
        saving={saving}
        error={saveError}
      />
    );
  } else if (screen === "results" && ranking) {
    page = (
      <ResultsScreen
        catalogue={catalogue}
        request={ranking.request}
        results={ranking.results}
        userCards={saved.userCards}
        onBack={() => setScreen("finder")}
        onPaid={(result) => paidWith(ranking, result)}
      />
    );
  } else {
    page = (
      <FinderScreen shops={catalogue.shops} recentShops={recentShops} onSetup={openSetup} onFind={find} />
    );
  }
  return <CatalogueContext.Provider value={catalogue}>{page}</CatalogueContext.Provider>;
}
