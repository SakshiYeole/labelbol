/**
 * Step 1 farm input and bottle label photo form for LabelBol.
 * Use cases: Lets the farmer select crop (segmented control), pest/disease
 * (searchable combobox), plot size in acres and sprayer tank in litres (compact
 * chips + inline custom input with unit suffix), and capture/select a bottle
 * label photo via a dashed upload dropzone before calling /api/read-label.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import { InlineAlert } from '@/components/InlineAlert.tsx';
import { PestCombobox } from '@/components/PestCombobox.tsx';
import { VoiceInputBar } from './VoiceInputBar.tsx';
import { formatAcresLabel } from '@/i18n/uiStrings.ts';
import type { LocalizedStrings } from '@/i18n/uiStrings.ts';
import { resizeLabelPhoto } from '@/lib/imageResize.ts';
import type { ResizedPhoto } from '@/lib/imageResize.ts';
import type { ParsedVoiceFields, SupportedCrop, SupportedLanguage } from '@/types.ts';

const PLOT_PRESETS = [0.5, 1, 2, 5];
const TANK_PRESETS = [10, 15, 16, 20];

export interface FarmInputValues {
  crop: SupportedCrop;
  pest: string;
  plotAcres: number;
  tankLitres: number;
  photo: ResizedPhoto;
}

export interface FarmInputFormProps {
  strings: LocalizedStrings;
  language: SupportedLanguage;
  pestsByCrop: Record<SupportedCrop, string[]>;
  initialCrop: SupportedCrop;
  initialPest: string;
  initialPlotAcres: number;
  initialTankLitres: number;
  initialPhoto: ResizedPhoto | null;
  isSubmitting: boolean;
  onSubmit: (values: FarmInputValues) => Promise<void>;
}

/**
 * Renders the single-column industrial farm parameters and bottle photo form.
 */
export function FarmInputForm({
  strings,
  language,
  pestsByCrop,
  initialCrop,
  initialPest,
  initialPlotAcres,
  initialTankLitres,
  initialPhoto,
  isSubmitting,
  onSubmit,
}: FarmInputFormProps) {
  const [crop, setCrop] = useState<SupportedCrop>(initialCrop);
  const availablePests = pestsByCrop[crop] ?? ['other / not sure'];
  const [pest, setPest] = useState<string>(
    availablePests.includes(initialPest)
      ? initialPest
      : availablePests[0] ?? 'other / not sure',
  );

  const [isCustomPlot, setIsCustomPlot] = useState<boolean>(
    !PLOT_PRESETS.includes(initialPlotAcres),
  );
  const [plotInput, setPlotInput] = useState<string>(String(initialPlotAcres));

  const [isCustomTank, setIsCustomTank] = useState<boolean>(
    !TANK_PRESETS.includes(initialTankLitres),
  );
  const [tankInput, setTankInput] = useState<string>(String(initialTankLitres));

  const [photo, setPhoto] = useState<ResizedPhoto | null>(initialPhoto);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const customPlotInputRef = useRef<HTMLInputElement | null>(null);
  const customTankInputRef = useRef<HTMLInputElement | null>(null);
  const hasUserSelectedPestRef = useRef<boolean>(false);

  // Sync pest selection when async /api/metadata populates options after initial render
  useEffect(() => {
    const list = pestsByCrop[crop] ?? ['other / not sure'];
    if (!list.includes(pest)) {
      setPest(list[0] ?? 'other / not sure');
    } else if (
      !hasUserSelectedPestRef.current &&
      pest === 'other / not sure' &&
      initialPest &&
      initialPest !== 'other / not sure' &&
      list.includes(initialPest)
    ) {
      setPest(initialPest);
    }
  }, [pestsByCrop, crop, initialPest, pest]);

  /**
   * Switches selected crop and resets pest selection to a valid option for that crop.
   */
  function handleCropChange(nextCrop: SupportedCrop): void {
    setCrop(nextCrop);
    const nextList = pestsByCrop[nextCrop] ?? ['other / not sure'];
    if (!nextList.includes(pest)) {
      setPest(nextList[0] ?? 'other / not sure');
    }
  }

  /**
   * Updates the selected pest and marks it as explicitly chosen by the user.
   */
  function handlePestChange(nextPest: string): void {
    hasUserSelectedPestRef.current = true;
    setPest(nextPest);
  }

  /**
   * Applies non-null spoken farm fields returned by POST /api/parse-voice into the editable controls.
   */
  const handleVoiceParsed = useCallback(
    (parsed: ParsedVoiceFields) => {
      setFormError(null);
      const nextCrop = parsed.crop ?? crop;
      if (parsed.crop) {
        setCrop(parsed.crop);
      }

      const nextList = pestsByCrop[nextCrop] ?? ['other / not sure'];
      if (parsed.pest && nextList.includes(parsed.pest)) {
        hasUserSelectedPestRef.current = true;
        setPest(parsed.pest);
      } else if (parsed.crop && !nextList.includes(pest)) {
        setPest(nextList[0] ?? 'other / not sure');
      }

      if (parsed.plotAcres !== null) {
        setPlotInput(String(parsed.plotAcres));
        setIsCustomPlot(!PLOT_PRESETS.includes(parsed.plotAcres));
      }

      if (parsed.tankLitres !== null) {
        setTankInput(String(parsed.tankLitres));
        setIsCustomTank(!TANK_PRESETS.includes(parsed.tankLitres));
      }
    },
    [crop, pest, pestsByCrop],
  );

  /**
   * Processes a selected or dropped image file through the client-side resizer.
   */
  async function processPhotoFile(file: File | undefined): Promise<void> {
    if (!file) {
      return;
    }
    setFormError(null);
    setIsResizing(true);
    try {
      const resized = await resizeLabelPhoto(file);
      setPhoto(resized);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not process the selected photo.',
      );
    } finally {
      setIsResizing(false);
    }
  }

  /**
   * Handles file input changes from camera or gallery pickers.
   */
  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    await processPhotoFile(file);
    event.target.value = '';
  }

  /**
   * Handles drag-and-drop image uploads on desktop viewports.
   */
  async function handleDrop(event: DragEvent<HTMLDivElement>): Promise<void> {
    event.preventDefault();
    setIsDraggingOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await processPhotoFile(file);
    }
  }

  /**
   * Validates all inputs and submits the resized photo for label reading.
   */
  async function handleFormSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (!crop || !pest) {
      setFormError(strings.validationSelectCropPest);
      return;
    }

    const parsedPlot = Number(plotInput);
    if (!Number.isFinite(parsedPlot) || parsedPlot <= 0 || parsedPlot > 10_000) {
      setFormError(strings.validationPlotAcres);
      return;
    }

    const parsedTank = Number(tankInput);
    if (!Number.isFinite(parsedTank) || parsedTank <= 0 || parsedTank > 5_000) {
      setFormError(strings.validationTankLitres);
      return;
    }

    if (!photo) {
      setFormError(strings.validationPhotoRequired);
      return;
    }

    await onSubmit({
      crop,
      pest,
      plotAcres: parsedPlot,
      tankLitres: parsedTank,
      photo,
    });
  }

  const parsedPlotValue = Number(plotInput);
  const plotUnitSuffix =
    Number.isFinite(parsedPlotValue) && Math.abs(parsedPlotValue - 1) < 1e-6
      ? strings.acreSingular
      : strings.acresUnit;

  return (
    <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-6">
      {/* Spoken Field Input (Kannada / Hindi / English) */}
      <VoiceInputBar
        strings={strings}
        language={language}
        disabled={isSubmitting || isResizing}
        onParsed={handleVoiceParsed}
      />

      {/* Section 1: Crop & Pest */}
      <section className="space-y-4">
        {/* Segmented Control for Crop */}
        <div>
          <span
            id="crop-group-label"
            className="block text-[13px] font-medium text-[var(--text-secondary)] mb-2"
          >
            {strings.cropLabel}
          </span>
          <div
            role="radiogroup"
            aria-labelledby="crop-group-label"
            className="grid grid-cols-2 gap-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
          >
            {(['rice', 'cotton'] as const).map((cropItem) => {
              const active = crop === cropItem;
              return (
                <button
                  key={cropItem}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleCropChange(cropItem)}
                  className={`min-h-[44px] rounded-[6px] px-3 py-2 text-sm font-medium whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-primary)] font-semibold text-[var(--accent-primary-fg)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {strings.crops[cropItem]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Searchable Pest / Disease Dropdown */}
        <PestCombobox
          id="pest-combobox"
          label={strings.pestLabel}
          value={pest}
          options={availablePests}
          otherOptionLabel={strings.pestOtherOption}
          searchPlaceholder={strings.pestSearchPlaceholder}
          noMatchesLabel={strings.pestNoMatches}
          disabled={isSubmitting}
          onChange={handlePestChange}
        />
      </section>

      {/* Section 2: Plot & Sprayer Measurements */}
      <section className="space-y-5 border-t border-[var(--border-subtle)] pt-6">
        {/* Plot Size (Acres) Compact Selectable Chips + Inline Custom Suffix Input */}
        <div>
          <span
            id="plot-size-label"
            className="block text-[13px] font-medium text-[var(--text-secondary)] mb-2"
          >
            {strings.plotAcresLabel}
          </span>
          <div
            role="group"
            aria-labelledby="plot-size-label"
            className="flex flex-wrap items-center gap-2"
          >
            {PLOT_PRESETS.map((val) => {
              const selected = !isCustomPlot && Number(plotInput) === val;
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setIsCustomPlot(false);
                    setPlotInput(String(val));
                  }}
                  className={`min-h-[44px] rounded-[6px] border px-3.5 py-2 text-sm tabular-nums whitespace-nowrap ${
                    selected
                      ? 'border-[var(--accent-selected-border)] bg-[var(--accent-selected-bg)] font-semibold text-[var(--accent-selected-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {formatAcresLabel(val, strings)}
                </button>
              );
            })}

            {!isCustomPlot ? (
              <button
                type="button"
                aria-pressed={false}
                onClick={() => {
                  setIsCustomPlot(true);
                  requestAnimationFrame(() => customPlotInputRef.current?.focus());
                }}
                className="min-h-[44px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                {strings.customOption}
              </button>
            ) : (
              <div className="inline-flex min-h-[44px] items-stretch overflow-hidden rounded-[6px] border border-[var(--accent-selected-border)] bg-[var(--bg-surface)] focus-within:ring-2 focus-within:ring-[var(--ring-focus)] focus-within:ring-offset-1">
                <input
                  ref={customPlotInputRef}
                  type="number"
                  inputMode="decimal"
                  min="0.05"
                  max="10000"
                  step="any"
                  value={plotInput}
                  onChange={(e) => setPlotInput(e.target.value)}
                  placeholder={strings.customPlaceholder}
                  aria-label={strings.plotAcresLabel}
                  className="w-24 bg-transparent px-3 py-2 text-sm font-medium tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <span className="flex items-center border-l border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-muted)] select-none">
                  {plotUnitSuffix}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Sprayer Tank Size (Litres) Compact Selectable Chips + Inline Custom Suffix Input */}
        <div>
          <span
            id="tank-size-label"
            className="block text-[13px] font-medium text-[var(--text-secondary)] mb-2"
          >
            {strings.tankLitresLabel}
          </span>
          <div
            role="group"
            aria-labelledby="tank-size-label"
            className="flex flex-wrap items-center gap-2"
          >
            {TANK_PRESETS.map((val) => {
              const selected = !isCustomTank && Number(tankInput) === val;
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setIsCustomTank(false);
                    setTankInput(String(val));
                  }}
                  className={`min-h-[44px] rounded-[6px] border px-3.5 py-2 text-sm tabular-nums whitespace-nowrap ${
                    selected
                      ? 'border-[var(--accent-selected-border)] bg-[var(--accent-selected-bg)] font-semibold text-[var(--accent-selected-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {val} {strings.litresUnit}
                </button>
              );
            })}

            {!isCustomTank ? (
              <button
                type="button"
                aria-pressed={false}
                onClick={() => {
                  setIsCustomTank(true);
                  requestAnimationFrame(() => customTankInputRef.current?.focus());
                }}
                className="min-h-[44px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                {strings.customOption}
              </button>
            ) : (
              <div className="inline-flex min-h-[44px] items-stretch overflow-hidden rounded-[6px] border border-[var(--accent-selected-border)] bg-[var(--bg-surface)] focus-within:ring-2 focus-within:ring-[var(--ring-focus)] focus-within:ring-offset-1">
                <input
                  ref={customTankInputRef}
                  type="number"
                  inputMode="decimal"
                  min="1"
                  max="5000"
                  step="any"
                  value={tankInput}
                  onChange={(e) => setTankInput(e.target.value)}
                  placeholder={strings.customPlaceholder}
                  aria-label={strings.tankLitresLabel}
                  className="w-24 bg-transparent px-3 py-2 text-sm font-medium tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <span className="flex items-center border-l border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-muted)] select-none">
                  {strings.litresUnit}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: Bottle Label Photo Upload Dropzone */}
      <section className="space-y-3 border-t border-[var(--border-subtle)] pt-6">
        <div className="space-y-1">
          <span className="block text-[13px] font-medium text-[var(--text-secondary)]">
            {strings.photoLabel}
          </span>
          <p className="text-xs text-[var(--text-muted)] leading-5">
            {strings.photoHint}
          </p>
        </div>

        {/* Hidden file inputs: camera (rear capture) and gallery (standard picker) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
          aria-label={strings.takePhotoButton}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
          aria-label={strings.chooseGalleryButton}
        />

        {!photo ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => void handleDrop(e)}
            className={`rounded-[8px] border border-dashed p-5 text-center space-y-4 ${
              isDraggingOver
                ? 'border-[var(--accent-selected-border)] bg-[var(--accent-selected-bg)]'
                : 'border-[var(--border-default)] bg-[var(--bg-subtle)]'
            }`}
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
              <svg
                className="h-5 w-5"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path
                  d="M3.5 6.5A1.5 1.5 0 0 1 5 5h1.6l1.1-1.5h4.6L13.4 5H15a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 15 16H5a1.5 1.5 0 0 1-1.5-1.5v-8Z"
                  strokeLinejoin="round"
                />
                <circle cx="10" cy="10.25" r="2.75" />
              </svg>
            </div>

            {isResizing ? (
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                {strings.resizingPhotoStatus}
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] disabled:opacity-50 whitespace-nowrap"
                >
                  <svg
                    className="h-4 w-4 text-[var(--text-secondary)]"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <path d="M2.5 5.25A1.25 1.25 0 0 1 3.75 4h1.3l.85-1.25h4.2L10.95 4h1.3a1.25 1.25 0 0 1 1.25 1.25v6.5A1.25 1.25 0 0 1 12.25 13h-8.5a1.25 1.25 0 0 1-1.25-1.25v-6.5Z" />
                    <circle cx="8" cy="8.25" r="2" />
                  </svg>
                  {strings.takePhotoButton}
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] disabled:opacity-50 whitespace-nowrap"
                >
                  <svg
                    className="h-4 w-4 text-[var(--text-secondary)]"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
                    <circle cx="5.75" cy="5.75" r="1" />
                    <path d="m3 11.5 3.25-3 2.5 2.25 2-1.75L13 11.5" strokeLinejoin="round" />
                  </svg>
                  {strings.chooseGalleryButton}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 flex items-center gap-3.5">
            <img
              src={photo.previewDataUrl}
              alt="Selected pesticide bottle label preview"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] object-cover shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)] tabular-nums truncate">
                {photo.width} × {photo.height} px
              </p>
              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                {Math.max(1, Math.round(photo.byteLength / 1024))} KB · JPEG
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={isResizing || isSubmitting}
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[44px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 whitespace-nowrap"
              >
                {strings.changePhotoButton}
              </button>
              <button
                type="button"
                disabled={isResizing || isSubmitting}
                onClick={() => setPhoto(null)}
                aria-label={strings.removePhotoButton}
                title={strings.removePhotoButton}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-transparent text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </section>

      {formError && (
        <InlineAlert
          tone="error"
          message={formError}
          dismissLabel={strings.dismissLabel}
          onDismiss={() => setFormError(null)}
        />
      )}

      {/* Sticky mobile bottom CTA bar (static inline button on sm+) */}
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-[var(--border-subtle)] bg-[var(--bg-sticky)] px-4 py-3 backdrop-blur-md sm:static sm:mx-0 sm:border-t-0 sm:bg-transparent sm:px-0 sm:py-0 sm:pt-2 sm:backdrop-blur-none">
        <button
          type="submit"
          disabled={isSubmitting || isResizing}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[6px] bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.99] disabled:opacity-50"
        >
          {isSubmitting ? strings.readingLabelStatus : strings.readLabelButton}
        </button>
      </div>
    </form>
  );
}
