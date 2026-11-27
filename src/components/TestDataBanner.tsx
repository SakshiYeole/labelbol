/**
 * High-visibility safety warning banner rendered whenever DATA_DIR !== "data".
 * Use cases: Prevents accidental field or demo confusion when local test fixtures
 * are loaded instead of verified CIB&RC CSV files.
 */

export interface TestDataBannerProps {
  visible: boolean;
}

/**
 * Renders a prominent sticky warning bar at the top of the viewport if test data is active.
 */
export function TestDataBanner({ visible }: TestDataBannerProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-400 text-neutral-950 border-b-2 border-neutral-950 px-4 py-3 text-center font-bold text-base sm:text-lg tracking-wide"
    >
      TEST DATA - do not use
    </div>
  );
}
