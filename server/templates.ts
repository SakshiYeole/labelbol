/**
 * Fixed Kannada and Hindi spoken/written output templates for LabelBol.
 * NOTE: ALL KANNADA AND HINDI TEMPLATES BELOW NEED REVIEW BY A NATIVE SPEAKER
 * BEFORE FIELD USE.
 * Use cases: Fills verified numbers into deterministic Kannada (kn) and Hindi (hi)
 * sentences for approved doses (speaking ONLY the higher-water plan when water is
 * a range, or total only for granules) and safety refusals ("ask your agriculture officer").
 */

import type {
  DoseCalculationResult,
  DoseUnit,
  RefusalReasonCode,
  SpeechPayload,
  SupportedCrop,
  SupportedLanguage,
} from '../src/shared/types.ts';
import { logFunctionCall } from './logger.ts';

const CROP_NAMES: Record<SupportedLanguage, Record<SupportedCrop, string>> = {
  kn: {
    rice: 'ಭತ್ತ',
    cotton: 'ಹತ್ತಿ',
  },
  hi: {
    rice: 'धान',
    cotton: 'कपास',
  },
};

const UNIT_NAMES: Record<SupportedLanguage, Record<DoseUnit, string>> = {
  kn: {
    ml: 'ಮಿಲಿಲೀಟರ್',
    g: 'ಗ್ರಾಂ',
  },
  hi: {
    ml: 'मिलीलीटर',
    g: 'ग्राम',
  },
};

/**
 * Formats a rounded decimal cleanly without trailing ".0" (e.g. 24.0 -> "24", 11.7 -> "11.7").
 */
export function formatDecimal(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

/**
 * Formats either a single amount or a min-max range in Kannada or Hindi.
 */
export function formatAmountOrRange(
  minVal: number,
  maxVal: number,
  unit: DoseUnit,
  language: SupportedLanguage,
): string {
  const unitWord = UNIT_NAMES[language][unit];
  if (Math.abs(maxVal - minVal) < 1e-6) {
    return `${formatDecimal(minVal)} ${unitWord}`;
  }
  return language === 'kn'
    ? `${formatDecimal(minVal)} ರಿಂದ ${formatDecimal(maxVal)} ${unitWord}`
    : `${formatDecimal(minVal)} से ${formatDecimal(maxVal)} ${unitWord}`;
}

/**
 * Builds the fixed Kannada or Hindi spoken text for an approved dose calculation.
 * Speaks ONLY the higher-water plan when water per hectare is a range.
 * Marked as needing review by a native speaker.
 */
export function buildApprovedSpeechPayload(
  dose: DoseCalculationResult,
  language: SupportedLanguage,
): SpeechPayload {
  logFunctionCall('buildApprovedSpeechPayload', {
    language,
    crop: dose.crop,
    isGranuleWithoutWater: dose.isGranuleWithoutWater,
  });

  const cropWord = CROP_NAMES[language][dose.crop];
  const acresStr = formatDecimal(dose.plotAcres);
  const totalStr = formatAmountOrRange(
    dose.totalProductMin,
    dose.totalProductMax,
    dose.doseUnit,
    language,
  );
  const waitStr = String(Math.round(dose.waitingDays));

  if (dose.isGranuleWithoutWater) {
    const text =
      language === 'kn'
        ? `${acresStr} ಎಕರೆ ${cropWord} ಬೆಳೆಗೆ ಒಟ್ಟು ${totalStr} ಔಷಧ ಬೇಕಾಗುತ್ತದೆ. ನೀರಿನಲ್ಲಿ ಬೆರೆಸುವಂತಿಲ್ಲ. ಕಟಾವಿಗೆ ಮುನ್ನ ${waitStr} ದಿನ ಕಾಯಿರಿ.`
        : `${acresStr} एकड़ ${cropWord} की फसल के लिए कुल ${totalStr} दवा लगेगी। इसे पानी में न मिलाएं। कटाई से पहले ${waitStr} दिन प्रतीक्षा करें।`;
    return { text, language, needsNativeSpeakerReview: true };
  }

  const spokenPlan =
    dose.mixingPlans.find((p) => p.isSpokenPlan) ?? dose.mixingPlans[0];
  const tankLitresStr = formatDecimal(spokenPlan.tankSizeLitres);
  const sentences: string[] = [];

  if (language === 'kn') {
    sentences.push(
      `${acresStr} ಎಕರೆ ${cropWord} ಬೆಳೆಗೆ ಒಟ್ಟು ${totalStr} ಔಷಧ ಮತ್ತು ${formatDecimal(spokenPlan.totalWaterLitres)} ಲೀಟರ್ ನೀರು ಬಳಸಿ.`,
    );
    if (spokenPlan.fullTanks > 0) {
      const perTankStr = formatAmountOrRange(
        spokenPlan.perFullTankMin,
        spokenPlan.perFullTankMax,
        dose.doseUnit,
        'kn',
      );
      sentences.push(
        `${tankLitresStr} ಲೀಟರ್‌ನ ${spokenPlan.fullTanks} ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗಳಿಗೆ ಪ್ರತಿ ಟ್ಯಾಂಕ್‌ನಲ್ಲಿ ${perTankStr} ಬೆರೆಸಿ.`,
      );
    }
    if (spokenPlan.lastTank) {
      const remProdStr = formatAmountOrRange(
        spokenPlan.lastTank.productMin,
        spokenPlan.lastTank.productMax,
        dose.doseUnit,
        'kn',
      );
      sentences.push(
        `ಕೊನೆಯ ಟ್ಯಾಂಕ್‌ನಲ್ಲಿ ${formatDecimal(spokenPlan.lastTank.waterLitres)} ಲೀಟರ್ ನೀರಿಗೆ ${remProdStr} ಬೆರೆಸಿ.`,
      );
    }
    sentences.push(`ಕಟಾವಿಗೆ ಮುನ್ನ ${waitStr} ದಿನ ಕಾಯಿರಿ.`);
  } else {
    sentences.push(
      `${acresStr} एकड़ ${cropWord} की फसल के लिए कुल ${totalStr} दवा और ${formatDecimal(spokenPlan.totalWaterLitres)} लीटर पानी का उपयोग करें।`,
    );
    if (spokenPlan.fullTanks > 0) {
      const perTankStr = formatAmountOrRange(
        spokenPlan.perFullTankMin,
        spokenPlan.perFullTankMax,
        dose.doseUnit,
        'hi',
      );
      sentences.push(
        `${tankLitresStr} लीटर के ${spokenPlan.fullTanks} पूरे टैंक में प्रति टैंक ${perTankStr} मिलाएं।`,
      );
    }
    if (spokenPlan.lastTank) {
      const remProdStr = formatAmountOrRange(
        spokenPlan.lastTank.productMin,
        spokenPlan.lastTank.productMax,
        dose.doseUnit,
        'hi',
      );
      sentences.push(
        `आखिरी टैंक में ${formatDecimal(spokenPlan.lastTank.waterLitres)} लीटर पानी में ${remProdStr} मिलाएं।`,
      );
    }
    sentences.push(`कटाई से पहले ${waitStr} दिन प्रतीक्षा करें।`);
  }

  return {
    text: sentences.join(' '),
    language,
    needsNativeSpeakerReview: true,
  };
}

/**
 * Builds the fixed Kannada or Hindi spoken refusal message stating why no dose
 * can be given and advising "ask your agriculture officer".
 * Marked as needing review by a native speaker.
 */
export function buildRefusalSpeechPayload(
  reasonCode: RefusalReasonCode,
  language: SupportedLanguage,
): SpeechPayload {
  logFunctionCall('buildRefusalSpeechPayload', { reasonCode, language });

  const knReasons: Record<RefusalReasonCode, string> = {
    data_unavailable:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಅಧಿಕೃತ ಅನುಮೋದಿತ ಮಾಹಿತಿ ಪಟ್ಟಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    banned_ingredient:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಕೀಟನಾಶಕದ ಘಟಕಾಂಶವು ನಿಷೇಧಿತ ಅಥವಾ ನಿರ್ಬಂಧಿತ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    not_pesticide_label:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಫೋಟೋ ಕೀಟನಾಶಕದ ಲೇಬಲ್ ಆಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    label_unreadable:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಲೇಬಲ್ ಸ್ಪಷ್ಟವಾಗಿ ಓದಲಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    composition_mismatch:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಲೇಬಲ್ ಮೇಲಿನ ಘಟಕಾಂಶ ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಸ್ಪಷ್ಟವಾಗಿ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    pest_not_sure:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಕೀಟ ಅಥವಾ ರೋಗದ ಹೆಸರು ಖಚಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    unapproved_use:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಬೆಳೆ ಮತ್ತು ಕೀಟಕ್ಕೆ ಈ ಕೀಟನಾಶಕವು ಅಧಿಕೃತ ಅನುಮೋದಿತ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    invalid_farm_input:
      'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ ಅಥವಾ ಟ್ಯಾಂಕ್ ಅಳತೆ ಸರಿಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
  };

  const hiReasons: Record<RefusalReasonCode, string> = {
    data_unavailable:
      'कोई मात्रा नहीं बताई जा सकती। आधिकारिक स्वीकृत डेटा सूची अभी उपलब्ध नहीं है। कृपया अपने कृषि अधिकारी से पूछें।',
    banned_ingredient:
      'कोई मात्रा नहीं बताई जा सकती। इस कीटनाशक का घटक प्रतिबंधित या नियंत्रित सूची में है। कृपया अपने कृषि अधिकारी से पूछें।',
    not_pesticide_label:
      'कोई मात्रा नहीं बताई जा सकती। यह फोटो कीटनाशक के लेबल की नहीं है। कृपया अपने कृषि अधिकारी से पूछें।',
    label_unreadable:
      'कोई मात्रा नहीं बताई जा सकती। लेबल साफ तौर पर पढ़ा नहीं जा सका। कृपया अपने कृषि अधिकारी से पूछें।',
    composition_mismatch:
      'कोई मात्रा नहीं बताई जा सकती। लेबल पर छपी संरचना और प्रतिशत मात्रा स्पष्ट रूप से मेल नहीं खा रही है। कृपया अपने कृषि अधिकारी से पूछें।',
    pest_not_sure:
      'कोई मात्रा नहीं बताई जा सकती। कीट या रोग की पहचान निश्चित नहीं है। कृपया अपने कृषि अधिकारी से पूछें।',
    unapproved_use:
      'कोई मात्रा नहीं बताई जा सकती। इस फसल और कीट के लिए यह कीटनाशक आधिकारिक स्वीकृत सूची में नहीं है। कृपया अपने कृषि अधिकारी से पूछें।',
    invalid_farm_input:
      'कोई मात्रा नहीं बताई जा सकती। खेत का आकार या टैंक का माप सही नहीं है। कृपया अपने कृषि अधिकारी से पूछें।',
  };

  return {
    text: language === 'kn' ? knReasons[reasonCode] : hiReasons[reasonCode],
    language,
    needsNativeSpeakerReview: true,
  };
}
