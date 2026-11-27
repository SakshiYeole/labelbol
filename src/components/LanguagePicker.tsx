/**
 * Language dropdown selector for LabelBol.
 * Use cases: Allows switching between English (default), Kannada (kn), and
 * Hindi (hi) from the top bar on any screen with a compact industrial select control.
 */

import type { SupportedLanguage } from '../types.ts';

export interface LanguagePickerProps {
  language: SupportedLanguage;
  label: string;
  disabled?: boolean;
  onChange: (language: SupportedLanguage) => void;
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: SupportedLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'kn', label: 'ಕನ್ನಡ' },
  { value: 'hi', label: 'हिन्दी' },
];

/**
 * Renders an accessible, compact dropdown for selecting the interface language.
 */
export function LanguagePicker({
  language,
  label,
  disabled = false,
  onChange,
}: LanguagePickerProps) {
  return (
    <div className="relative shrink-0">
      <label htmlFor="language-select" className="sr-only">
        {label}
      </label>
      <select
        id="language-select"
        value={language}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as SupportedLanguage)}
        className="min-h-[44px] appearance-none rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3 pr-8 py-2 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        aria-hidden="true"
      >
        <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
