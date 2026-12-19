// Loads the card catalogue and the user's saved setup, then shows the screens:
// no cards saved yet -> setup (goal, then add cards); otherwise -> "Which card?" -> "Best card".
// "My wallet" (the user's cards, goal and data) and "My savings" are opened from "Which card?" when needed.

import { useEffect, useState } from "react";
import { CatalogueContext } from "./catalogueContext.ts";
import { fetchCatalogue } from "./catalogue.ts";
import { CardsScreen } from "./components/CardsScreen.tsx";
import { FinderScreen, type OwnPlace, type PurchaseRequest, type RecentPlace } from "./components/FinderScreen.tsx";
import { InstallBanner } from "./components/InstallBanner.tsx";
import { GoalScreen } from "./components/GoalScreen.tsx";
import { ResultsScreen } from "./components/ResultsScreen.tsx";
import { SavingsScreen } from "./components/SavingsScreen.tsx";
import { Shell } from "./components/Shell.tsx";
import { WalletScreen } from "./components/WalletScreen.tsx";
import {
  DEFAULT_PREFERENCES,
  deleteAllData,
  forgetPlace,
  getPreferences,
  listCards,
  listPlaces,
  listPurchases,
  logPurchase,
  type LoggedPurchase,
  rememberOwnPlace,
  rememberShop,
  saveSetup,
  type Place,
} from "./db/db.ts";
import { rank } from "./engine/rank.ts";
import type { Catalogue, IsoDate, RankedCard, UserCard, UserPreferences } from "./engine/types.ts";
import { choiceFor, goalFor, type GoalChoice } from "./goals.ts";
import { todayLocal } from "./till.ts";
import { withUsage } from "./usage.ts";

type Screen = "goal" | "cards" | "wallet" | "savings" | "finder" | "results";

// What's saved on the device. userCards only holds cards that are in the catalogue.
type Saved = { catalogue: Catalogue; userCards: UserCard[]; preferences: UserPreferences };
// The setup being edited. It only replaces the saved setup when saving works ("Done" the first time,
// "Save changes" on My wallet).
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

// The user's places, for the "Which card?" screen. Shops no longer in the catalogue are left out of Recent.
type Places = { own: OwnPlace[]; recent: RecentPlace[] };

function placesFor(catalogue: Catalogue, places: Place[]): Places {
  const own: OwnPlace[] = [];
  const recent: RecentPlace[] = [];
  for (const place of places) {
    if (place.name !== undefined) {
      const ownPlace = { key: place.key, name: place.name, category: place.category };
      own.push(ownPlace);
      recent.push({ own: ownPlace });
    } else {
      const shop = catalogue.shops.find((s) => s.id === place.shopId);
      if (shop) recent.push({ shop });
    }
  }
  return { own, recent };
}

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
  // The goal before "Change" on My wallet, so Cancel on the goal screen can put it back.
  const [goalBeforeChange, setGoalBeforeChange] = useState<GoalChoice>("cash");
  const [ranking, setRanking] = useState<Ranking | null>(null);
  // Places the user has looked up, and the ones they typed themselves.
  const [places, setPlaces] = useState<Places>({ own: [], recent: [] });
  // Purchases logged with "Paid with this", used to track each card's reward limits.
  const [purchases, setPurchases] = useState<LoggedPurchase[]>([]);

  useEffect(() => {
    document.title = "Which card?";
    let cancelled = false;
    Promise.all([fetchCatalogue(), listCards(), getPreferences(), listPlaces(), listPurchases()])
      .then(([catalogue, cards, preferences, savedPlaces, savedPurchases]) => {
        if (cancelled) return;
        const userCards = inCatalogue(catalogue, cards);
        setState({ status: "ready", saved: { catalogue, userCards, preferences } });
        setPlaces(placesFor(catalogue, savedPlaces));
        setPurchases(savedPurchases);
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

  // Once there's a saved setup, the goal and card screens are reached from My wallet and go back to it.
  const openWallet = () => {
    setDraft(draftFrom(saved));
    setSaveError(null);
    setScreen("wallet");
  };

  // Wipes everything saved on the device and starts setup again from the first screen.
  const deleteAll = async () => {
    await deleteAllData();
    const empty = { preferences: DEFAULT_PREFERENCES, userCards: [] };
    setState({ status: "ready", saved: { ...saved, ...empty } });
    setPurchases([]);
    setPlaces({ own: [], recent: [] });
    setRanking(null);
    setDraft(draftFrom(empty));
    setScreen("goal");
  };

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
      userCards: withUsage(catalogue, saved.userCards, purchases, date),
      preferences: saved.preferences,
    });
    setRanking({ request, date, results });
    setScreen("results");
    // Remember the place for Recent (and, for a place typed by the user, its category). If this fails,
    // the results still show; the place just isn't remembered.
    const remember = request.shopId
      ? rememberShop(request.shopId)
      : request.placeName
        ? rememberOwnPlace(request.placeName, request.category)
        : Promise.resolve();
    remember.then(refreshPlaces).catch(() => {});
  };

  const refreshPlaces = async () => setPlaces(placesFor(catalogue, await listPlaces()));

  const forget = (key: string) => {
    // Gone from the screen straight away; from the device as soon as the database has done it.
    setPlaces({
      own: places.own.filter((p) => p.key !== key),
      recent: places.recent.filter((p) => !("own" in p && p.own.key === key)),
    });
    forgetPlace(key).catch(() => refreshPlaces().catch(() => {}));
  };

  const paidWith = async ({ request, date }: Ranking, result: RankedCard) => {
    const logged = await logPurchase({
      date,
      amountPence: request.amountPence,
      ...(request.shopId && { shopId: request.shopId }),
      ...(request.placeName && { placeName: request.placeName }),
      category: request.category,
      foreignCurrency: request.foreign,
      cardId: result.cardId,
      ruleId: result.ruleId,
      currencyId: result.currencyId,
      rewardUnits: result.rewardUnits,
      valuePence: result.valuePence,
    });
    setPurchases((all) => [...all, logged]);
  };

  const setOpenedOn = (cardId: string, date: IsoDate | undefined) =>
    setDraft((current) => {
      const openedOn = { ...current.openedOn };
      if (date) openedOn[cardId] = date;
      else delete openedOn[cardId];
      return { ...current, openedOn };
    });

  let page;
  if (screen === "goal") {
    page = (
      <GoalScreen
        selected={draft.goal}
        onSelect={(goal) => setDraft({ ...draft, goal })}
        step={hasSavedSetup ? undefined : 1}
        onNext={() => setScreen(hasSavedSetup ? "wallet" : "cards")}
        onCancel={
          hasSavedSetup
            ? () => {
                setDraft((current) => ({ ...current, goal: goalBeforeChange }));
                setScreen("wallet");
              }
            : undefined
        }
      />
    );
  } else if (screen === "cards") {
    page = (
      <CardsScreen
        cards={catalogue.cards}
        issuers={catalogue.issuers}
        walletIds={draft.walletIds}
        onChange={(walletIds) => setDraft({ ...draft, walletIds })}
        openedOn={draft.openedOn}
        onOpenedOnChange={setOpenedOn}
        step={hasSavedSetup ? undefined : 2}
        onBack={hasSavedSetup ? undefined : () => setScreen("goal")}
        onDone={hasSavedSetup ? () => setScreen("wallet") : save}
        saving={saving}
        error={saveError}
      />
    );
  } else if (screen === "wallet") {
    page = (
      <WalletScreen
        cards={catalogue.cards}
        issuers={catalogue.issuers}
        walletIds={draft.walletIds}
        onChange={(walletIds) => setDraft({ ...draft, walletIds })}
        openedOn={draft.openedOn}
        onOpenedOnChange={setOpenedOn}
        goal={draft.goal}
        onChangeGoal={() => {
          setGoalBeforeChange(draft.goal);
          setScreen("goal");
        }}
        onAddCard={() => setScreen("cards")}
        onCancel={() => setScreen("finder")}
        onSave={save}
        saving={saving}
        error={saveError}
        onDeleteAll={deleteAll}
      />
    );
  } else if (screen === "savings") {
    page = <SavingsScreen
        catalogue={catalogue}
        purchases={purchases}
        goal={saved.preferences.goal}
        onBack={() => setScreen("finder")}
      />;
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
      <FinderScreen
        shops={catalogue.shops}
        ownPlaces={places.own}
        recent={places.recent}
        onForget={forget}
        onOpenWallet={openWallet}
        onOpenSavings={() => setScreen("savings")}
        onFind={find}
      />
    );
  }
  return (
    <CatalogueContext.Provider value={catalogue}>
      {page}
      {screen === "finder" && <InstallBanner />}
    </CatalogueContext.Provider>
  );
}
