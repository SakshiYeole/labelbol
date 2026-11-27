/**
 * Three-step horizontal workflow indicator for LabelBol.
 * Use cases: Communicates current progress across the three core stages
 * (1 Crop & Plot -> 2 Photo -> 3 Result) using restrained utilitarian styling.
 */

export type ActiveStepNumber = 1 | 2 | 3;

export interface StepIndicatorProps {
  currentStep: ActiveStepNumber;
  labels: {
    step1: string;
    step2: string;
    step3: string;
  };
}

/**
 * Renders an accessible 3-step horizontal progress bar with crisp hairlines.
 */
export function StepIndicator({ currentStep, labels }: StepIndicatorProps) {
  const steps: ReadonlyArray<{ num: ActiveStepNumber; label: string }> = [
    { num: 1, label: labels.step1 },
    { num: 2, label: labels.step2 },
    { num: 3, label: labels.step3 },
  ];

  return (
    <nav aria-label="Progress" className="w-full py-1">
      <ol className="flex items-center">
        {steps.map((item, idx) => {
          const isCompleted = item.num < currentStep;
          const isCurrent = item.num === currentStep;

          return (
            <li
              key={item.num}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex items-center ${idx < steps.length - 1 ? 'flex-1' : 'shrink-0'}`}
            >
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                    isCompleted || isCurrent
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {isCompleted ? (
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      aria-hidden="true"
                    >
                      <path
                        d="M3.5 8.25 6.5 11.25 12.5 5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    item.num
                  )}
                </span>

                <span
                  className={`text-xs sm:text-[13px] whitespace-nowrap ${
                    isCurrent
                      ? 'font-semibold text-[var(--text-primary)]'
                      : isCompleted
                        ? 'font-medium text-[var(--text-secondary)]'
                        : 'font-medium text-[var(--text-muted)]'
                  }`}
                >
                  {item.label}
                </span>
              </div>

              {idx < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`mx-2.5 sm:mx-3 h-px flex-1 ${
                    isCompleted
                      ? 'bg-[var(--accent-selected-border)]'
                      : 'bg-[var(--border-subtle)]'
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
