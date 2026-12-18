// Setup step 1: "What do you want back from your cards?" Also reached from My wallet to change it.

import { GOAL_CHOICES, type GoalChoice } from "../goals.ts";
import { Icon, Shell } from "./Shell.tsx";

export function GoalScreen({
  selected,
  onSelect,
  onNext,
  onCancel,
  step,
}: {
  selected: GoalChoice;
  onSelect: (goal: GoalChoice) => void;
  onNext: () => void;
  // Only when coming from My wallet: back there without the change.
  onCancel?: () => void;
  // The setup step, shown the first time only.
  step?: number;
}) {
  return (
    <Shell step={step}>
      <section className="screen goal-screen">
        <div className="eyebrow">Set up your wallet</div>
        <h1>What do you want back from your cards?</h1>
        <p className="intro">
          Whatever you pick, we still find the best card for each thing you buy. You can change this any time.
        </p>
        <div className="goal-grid" role="radiogroup" aria-label="Rewards preference">
          {GOAL_CHOICES.map((goal, index) => (
            <button
              type="button"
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
          {onCancel && (
            <button type="button" className="text-button" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="button" className="primary-button" onClick={onNext}>
            {step ? "Next" : "Done"} <Icon name={step ? "arrow" : "check"} size={18} />
          </button>
        </div>
      </section>
    </Shell>
  );
}
