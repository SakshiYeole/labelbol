/**
 * Root single-column application shell for LabelBol (Step 1 foundation).
 * Use cases: Verifies backend connectivity (/api/metadata), renders the mandatory
 * TEST DATA warning banner when DATA_DIR !== "data", and sets up the single-column
 * system-font layout for early AI Studio Publish verification.
 */

import { useEffect, useState } from 'react';
import { TestDataBanner } from './components/TestDataBanner.tsx';
import type { MetadataResponse } from './shared/types.ts';

/**
 * Renders the single-column LabelBol application shell.
 */
export default function App() {
  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchMetadata(): Promise<void> {
      try {
        const res = await fetch('/api/metadata');
        const body = await res.json();
        if (!res.ok) {
          if (!cancelled) {
            setServerError(body?.error ?? `Server returned ${res.status}`);
          }
          return;
        }
        if (!cancelled) {
          setMetadata(body as MetadataResponse);
          setServerError(null);
        }
      } catch {
        if (!cancelled) {
          setServerError('Unable to reach LabelBol server.');
        }
      }
    }

    void fetchMetadata();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#141615]">
      <TestDataBanner visible={Boolean(metadata?.isTestData)} />

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
        <header className="flex items-center justify-between border-b border-[#D6D5CE] pb-4">
          <h1 className="text-2xl font-bold tracking-tight">LabelBol</h1>
          <span className="text-sm text-neutral-600">ಕನ್ನಡ · हिन्दी</span>
        </header>

        {serverError ? (
          <section
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 space-y-1"
          >
            <p className="font-semibold">Server Notice</p>
            <p className="text-sm">{serverError}</p>
          </section>
        ) : (
          <section className="rounded-xl border border-[#D6D5CE] bg-white p-5 space-y-3">
            <h2 className="text-lg font-semibold">
              Pesticide Label Checker &amp; Dose Calculator
            </h2>
            <p className="text-base text-neutral-700 leading-relaxed">
              Server shell is active for{' '}
              <span className="font-medium">
                {metadata ? metadata.crops.join(' & ') : 'rice & cotton'}
              </span>
              . Safety engine, official CIB&amp;RC checks, and Kannada/Hindi voice
              guidance are being added next.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
