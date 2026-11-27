/**
 * High-visibility safety warning banner rendered whenever DATA_DIR !== "data".
 * Use cases: Prevents accidental field or demo confusion when local test fixtures
 * are loaded instead of verified CIB&RC CSV files.
 */

export interface TestDataBannerProps {
  visible: boolean;
}

/**
 * Renders a compact, unmistakable sticky warning bar when non-production test data is active.
 */
export function TestDataBanner({ visible }: TestDataBannerProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full border-b border-[var(--status-warning-border)] bg-amber-400 px-4 py-2 text-center text-xs sm:text-sm font-bold tracking-wide text-slate-950"
    >
      TEST DATA - do not use
    </div>
  );
}
