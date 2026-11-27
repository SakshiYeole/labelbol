/**
 * Step 1 farm input and camera photo capture form for LabelBol.
 * Use cases: Lets the farmer choose crop (rice/cotton), pest (loaded from
 * approved_uses.csv for that crop + "other / not sure"), plot size presets or
 * custom acres, sprayer tank size presets or custom litres, and take/select a
 * bottle label photo resized to <= 2048px JPEG 0.9 before calling /api/read-label.
 */

import { useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { LocalizedStrings } from '../../i18n/uiStrings.ts';
import type { SupportedCrop } from '../../types.ts';
import { resizeLabelPhoto } from '../../lib/imageResize.ts';
import type { ResizedPhoto } from '../../lib/imageResize.ts';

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
 * Renders the single-column farm parameters and camera input form.
 */
export function FarmInputForm({
  strings,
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
    availablePests.includes(initialPest) ? initialPest : availablePests[0] ?? 'other / not sure',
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
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
   * Resizes a newly captured or selected bottle photo on the client.
   */
  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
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

  return (
    <form
      onSubmit={(e) => void handleFormSubmit(e)}
      className="rounded-2xl border border-[#D6D5CE] bg-white p-5 space-y-6"
    >
      <h2 className="text-lg font-bold text-[#141615]">{strings.step1Title}</h2>

      {/* Crop Selection */}
      <div className="space-y-2">
        <label className="block text-base font-semibold text-[#141615]">
          {strings.cropLabel}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {(['rice', 'cotton'] as const).map((cropItem) => {
            const active = crop === cropItem;
            return (
              <button
                key={cropItem}
                type="button"
                onClick={() => handleCropChange(cropItem)}
                className={`min-h-[48px] rounded-xl px-4 py-2.5 text-base font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1B5E3A] text-white'
                    : 'border border-[#D6D5CE] bg-[#FAF9F5] text-[#141615] hover:bg-neutral-100'
                }`}
              >
                {strings.crops[cropItem]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pest Selection (English pest names + localized "other / not sure" display) */}
      <div className="space-y-2">
        <label
          htmlFor="pest-select"
          className="block text-base font-semibold text-[#141615]"
        >
          {strings.pestLabel}
        </label>
        <select
          id="pest-select"
          value={pest}
          onChange={(e) => setPest(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] px-4 py-2.5 text-base text-[#141615] focus:border-[#1B5E3A] focus:outline-none"
        >
          {availablePests.map((pestOption) => (
            <option key={pestOption} value={pestOption}>
              {pestOption === 'other / not sure'
                ? strings.pestOtherOption
                : pestOption}
            </option>
          ))}
        </select>
      </div>

      {/* Plot Size (Acres) Presets + Custom */}
      <div className="space-y-2">
        <label className="block text-base font-semibold text-[#141615]">
          {strings.plotAcresLabel}
        </label>
        <div className="grid grid-cols-3 gap-2">
          {PLOT_PRESETS.map((val) => {
            const selected = !isCustomPlot && Number(plotInput) === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setIsCustomPlot(false);
                  setPlotInput(String(val));
                }}
                className={`min-h-[48px] rounded-xl px-3 py-2 text-base font-semibold tabular-nums whitespace-nowrap ${
                  selected
                    ? 'bg-[#1B5E3A] text-white'
                    : 'border border-[#D6D5CE] bg-[#FAF9F5] text-[#141615] hover:bg-neutral-100'
                }`}
              >
                {val} {strings.acresUnit}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsCustomPlot(true)}
            className={`min-h-[48px] col-span-2 rounded-xl px-3 py-2 text-base font-semibold whitespace-nowrap ${
              isCustomPlot
                ? 'bg-[#1B5E3A] text-white'
                : 'border border-[#D6D5CE] bg-[#FAF9F5] text-[#141615] hover:bg-neutral-100'
            }`}
          >
            {strings.customOption}
          </button>
        </div>
        {isCustomPlot && (
          <input
            type="number"
            inputMode="decimal"
            min="0.05"
            max="10000"
            step="any"
            value={plotInput}
            onChange={(e) => setPlotInput(e.target.value)}
            placeholder={strings.customPlaceholder}
            aria-label={strings.plotAcresLabel}
            className="min-h-[48px] w-full rounded-xl border border-[#D6D5CE] bg-white px-4 py-2.5 text-base tabular-nums text-[#141615] focus:border-[#1B5E3A] focus:outline-none"
          />
        )}
      </div>

      {/* Tank Size (Litres) Presets + Custom */}
      <div className="space-y-2">
        <label className="block text-base font-semibold text-[#141615]">
          {strings.tankLitresLabel}
        </label>
        <div className="grid grid-cols-3 gap-2">
          {TANK_PRESETS.map((val) => {
            const selected = !isCustomTank && Number(tankInput) === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setIsCustomTank(false);
                  setTankInput(String(val));
                }}
                className={`min-h-[48px] rounded-xl px-3 py-2 text-base font-semibold tabular-nums whitespace-nowrap ${
                  selected
                    ? 'bg-[#1B5E3A] text-white'
                    : 'border border-[#D6D5CE] bg-[#FAF9F5] text-[#141615] hover:bg-neutral-100'
                }`}
              >
                {val} {strings.litresUnit}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsCustomTank(true)}
            className={`min-h-[48px] col-span-2 rounded-xl px-3 py-2 text-base font-semibold whitespace-nowrap ${
              isCustomTank
                ? 'bg-[#1B5E3A] text-white'
                : 'border border-[#D6D5CE] bg-[#FAF9F5] text-[#141615] hover:bg-neutral-100'
            }`}
          >
            {strings.customOption}
          </button>
        </div>
        {isCustomTank && (
          <input
            type="number"
            inputMode="decimal"
            min="1"
            max="5000"
            step="any"
            value={tankInput}
            onChange={(e) => setTankInput(e.target.value)}
            placeholder={strings.customPlaceholder}
            aria-label={strings.tankLitresLabel}
            className="min-h-[48px] w-full rounded-xl border border-[#D6D5CE] bg-white px-4 py-2.5 text-base tabular-nums text-[#141615] focus:border-[#1B5E3A] focus:outline-none"
          />
        )}
      </div>

      {/* Bottle Label Camera / File Input */}
      <div className="space-y-3">
        <label className="block text-base font-semibold text-[#141615]">
          {strings.photoLabel}
        </label>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
          aria-label={strings.photoLabel}
        />

        <button
          type="button"
          disabled={isResizing || isSubmitting}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[52px] w-full rounded-xl border border-[#1B5E3A] bg-[#F2F6F3] px-4 py-3 text-base font-semibold text-[#1B5E3A] hover:bg-[#E5EFE8] disabled:opacity-60"
        >
          {isResizing
            ? strings.resizingPhotoStatus
            : photo
              ? strings.changePhotoButton
              : strings.takePhotoButton}
        </button>

        {photo && (
          <div className="rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] p-3 flex items-center gap-3">
            <img
              src={photo.previewDataUrl}
              alt="Selected pesticide bottle label preview"
              referrerPolicy="no-referrer"
              className="h-20 w-20 rounded-lg object-cover border border-[#D6D5CE] bg-white shrink-0"
            />
            <div className="text-sm text-neutral-700 space-y-0.5 tabular-nums">
              <p className="font-medium text-[#141615]">
                {photo.width} × {photo.height} px
              </p>
              <p>{Math.max(1, Math.round(photo.byteLength / 1024))} KB · JPEG</p>
            </div>
          </div>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-[#B91C1C] bg-[#FEF2F2] p-3.5 text-sm font-medium text-[#991B1B]"
        >
          {formError}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting || isResizing}
        className="min-h-[54px] w-full rounded-xl bg-[#1B5E3A] px-5 py-3.5 text-base font-bold text-white hover:bg-[#154A2E] disabled:opacity-60 transition-colors"
      >
        {isSubmitting ? strings.readingLabelStatus : strings.readLabelButton}
      </button>
    </form>
  );
}
