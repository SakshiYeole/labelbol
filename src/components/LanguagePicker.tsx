/**
 * Language dropdown selector for LabelBol.
 * Use cases: Allows switching between English (default), Kannada (kn), and
 * Hindi (hi) from the header bar on any screen.
 */

import type { SupportedLanguage } from '../shared/types.ts';

export interface LanguagePickerProps {
  language: SupportedLanguage;
  label: string;
  disabled?: boolean;
  onChange: (language: SupportedLanguage) => void;
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: SupportedLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
];

/**
 * Renders an accessible native dropdown box for selecting the app language.
 */
export function LanguagePicker({
  language,
  label,
  disabled = false,
  onChange,
}: LanguagePickerProps) {
  return (
    <div className="shrink-0">
      <label htmlFor="language-select" className="sr-only">
        {label}
      </label>
      <select
        id="language-select"
        value={language}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as SupportedLanguage)}
        className="min-h-[44px] rounded-xl border border-[#D6D5CE] bg-white px-3 py-2 text-sm font-semibold text-[#141615] hover:bg-neutral-50 focus:border-[#1B5E3A] focus:outline-none disabled:opacity-60"
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
