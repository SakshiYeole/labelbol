/**
 * Opening Kannada / Hindi language selector for LabelBol.
 * Use cases: Gives farmers a clear, large-button choice between Kannada (kn)
 * and Hindi (hi) when opening the app, before showing farm and label inputs.
 */

import type { SupportedLanguage } from '../shared/types.ts';

export interface LanguagePickerProps {
  onSelectLanguage: (language: SupportedLanguage) => void;
}

/**
 * Renders the initial full-width single-column language selection card.
 */
export function LanguagePicker({ onSelectLanguage }: LanguagePickerProps) {
  return (
    <section
      aria-labelledby="lang-picker-heading"
      className="rounded-2xl border border-[#D6D5CE] bg-white p-6 space-y-6"
    >
      <div className="space-y-2">
        <h2
          id="lang-picker-heading"
          className="text-xl font-bold text-[#141615] leading-snug"
        >
          ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ · भाषा चुनें
        </h2>
        <p className="text-base text-neutral-700 leading-relaxed">
          ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಪರಿಶೀಲಿಸಲು ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆರಿಸಿ.
          <br />
          कीटनाशक बोतल का लेबल जाँचने के लिए अपनी भाषा चुनें।
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <button
          type="button"
          onClick={() => onSelectLanguage('kn')}
          className="min-h-[56px] w-full rounded-xl bg-[#1B5E3A] px-5 py-3.5 text-left text-white hover:bg-[#154A2E] active:scale-[0.99] transition-transform flex items-center justify-between"
        >
          <span className="text-lg font-bold whitespace-nowrap">ಕನ್ನಡ</span>
          <span className="text-sm text-white/90 whitespace-nowrap">Kannada</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectLanguage('hi')}
          className="min-h-[56px] w-full rounded-xl border border-[#1B5E3A] bg-white px-5 py-3.5 text-left text-[#141615] hover:bg-[#F2F6F3] active:scale-[0.99] transition-transform flex items-center justify-between"
        >
          <span className="text-lg font-bold whitespace-nowrap">हिन्दी</span>
          <span className="text-sm text-neutral-700 whitespace-nowrap">Hindi</span>
        </button>
      </div>
    </section>
  );
}
