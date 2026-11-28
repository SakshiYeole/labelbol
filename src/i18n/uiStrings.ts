/**
 * English (en), Kannada (kn), and Hindi (hi) UI copy dictionary and unit formatters for LabelBol.
 * NOTE: ALL KANNADA AND HINDI UI STRINGS NEED REVIEW BY A NATIVE SPEAKER.
 * Use cases: Provides concise, plain-language localized labels for the mobile-first
 * workflow while keeping pesticide chemical names, strength percentages, and
 * formulation codes in English exactly as printed on pesticide bottles.
 */

import type {
  RefusalReasonCode,
  SupportedCrop,
  SupportedLanguage,
} from '@/types.ts';

export interface LocalizedStrings {
  appSubtitle: string;
  languageSelectorLabel: string;
  switchLanguageLabel: string;
  toggleDarkModeLabel: string;
  toggleLightModeLabel: string;
  stepCropPlotLabel: string;
  stepPhotoLabel: string;
  stepResultLabel: string;
  chooseLanguageTitle: string;
  chooseLanguageHint: string;
  dataNotReadyBanner: string;
  retryLabel: string;
  dismissLabel: string;
  voiceInputTitle: string;
  voiceInputHint: string;
  voiceStartButton: string;
  voiceStopButton: string;
  voiceCancelButton: string;
  voiceRecordingStatus: string;
  voiceParsingStatus: string;
  voiceHeardPrefix: string;
  voiceReviewHint: string;
  voiceNothingHeardError: string;
  voiceUnsupportedError: string;
  voicePermissionDeniedError: string;
  voiceTooLargeError: string;
  voiceParseFailedError: string;
  step1Title: string;
  cropLabel: string;
  crops: Record<SupportedCrop, string>;
  pestLabel: string;
  pestSearchPlaceholder: string;
  pestNoMatches: string;
  pestOtherOption: string;
  plotAcresLabel: string;
  acreSingular: string;
  acresUnit: string;
  tankLitresLabel: string;
  litresUnit: string;
  customOption: string;
  customPlaceholder: string;
  photoLabel: string;
  photoHint: string;
  takePhotoButton: string;
  chooseGalleryButton: string;
  changePhotoButton: string;
  removePhotoButton: string;
  resizingPhotoStatus: string;
  readLabelButton: string;
  readingLabelStatus: string;
  validationSelectCropPest: string;
  validationPlotAcres: string;
  validationTankLitres: string;
  validationPhotoRequired: string;
  step2Title: string;
  step2Subtitle: string;
  printedCompositionLabel: string;
  activeIngredientsLabel: string;
  formulationCodeLabel: string;
  notDetectedValue: string;
  notPesticideWarning: string;
  unreadableWarning: string;
  confirmLabelButton: string;
  calculatingDoseStatus: string;
  retakePhotoButton: string;
  backToInputsButton: string;
  approvedHeading: string;
  approvedStatusBadge: string;
  refusedHeading: string;
  refusedStatusBadge: string;
  askOfficerCallout: string;
  totalProductLabel: string;
  waitingPeriodLabel: string;
  daySingular: string;
  daysUnit: string;
  granuleNoWaterNotice: string;
  higherWaterPlanHeading: string;
  lowerWaterPlanHeading: string;
  spokenPlanNote: string;
  waterRateLabel: string;
  perHectareSuffix: string;
  totalWaterForPlotLabel: string;
  fullTankSingular: string;
  fullTanksLabel: string;
  eachFullTankMixLabel: string;
  lastPartTankLabel: string;
  spokenGuidanceLabel: string;
  nativeReviewNote: string;
  playAudioButton: string;
  loadingAudioStatus: string;
  stopAudioButton: string;
  audioErrorFallback: string;
  startOverButton: string;
  sourcePrefix: string;
  refusalReasonTitles: Record<RefusalReasonCode, string>;
}

export const UI_STRINGS: Record<SupportedLanguage, LocalizedStrings> = {
  en: {
    appSubtitle: 'Pesticide label check and dose calculator',
    languageSelectorLabel: 'Language',
    switchLanguageLabel: 'English',
    toggleDarkModeLabel: 'Switch to dark mode',
    toggleLightModeLabel: 'Switch to light mode',
    stepCropPlotLabel: 'Crop & Plot',
    stepPhotoLabel: 'Photo',
    stepResultLabel: 'Result',
    chooseLanguageTitle: 'Language',
    chooseLanguageHint:
      'Photo the bottle label to check the approved dose from official records.',
    dataNotReadyBanner:
      'Official CIB&RC data tables are not loaded yet. No dose can be issued until verified data is present.',
    retryLabel: 'Retry',
    dismissLabel: 'Dismiss',
    voiceInputTitle: 'Speak field details',
    voiceInputHint: 'Say crop, pest, plot size, and tank size (up to 15 s).',
    voiceStartButton: 'Speak',
    voiceStopButton: 'Stop & fill',
    voiceCancelButton: 'Cancel',
    voiceRecordingStatus: 'Listening',
    voiceParsingStatus: 'Filling fields...',
    voiceHeardPrefix: 'Heard',
    voiceReviewHint: 'Review the filled fields below before taking the bottle photo.',
    voiceNothingHeardError: 'No crop, pest, plot, or tank details were heard. Try again or select manually below.',
    voiceUnsupportedError: 'Voice recording is not supported on this browser. Please select options below.',
    voicePermissionDeniedError: 'Microphone access was blocked. Allow microphone permission or select options below.',
    voiceTooLargeError: 'Recording is too long. Please keep it under 15 seconds.',
    voiceParseFailedError: 'Could not understand the recording. Try again or select options below.',
    step1Title: 'Crop, plot & bottle photo',
    cropLabel: 'Crop',
    crops: {
      rice: 'Rice',
      cotton: 'Cotton',
    },
    pestLabel: 'Pest or disease',
    pestSearchPlaceholder: 'Search pest or disease...',
    pestNoMatches: 'No matching pest found',
    pestOtherOption: 'Other / not sure',
    plotAcresLabel: 'Plot size',
    acreSingular: 'acre',
    acresUnit: 'acres',
    tankLitresLabel: 'Sprayer tank',
    litresUnit: 'L',
    customOption: 'Custom',
    customPlaceholder: '0.0',
    photoLabel: 'Bottle label photo',
    photoHint: 'Capture the printed active ingredients, % strength, and formulation code.',
    takePhotoButton: 'Take photo',
    chooseGalleryButton: 'Gallery',
    changePhotoButton: 'Replace photo',
    removePhotoButton: 'Remove',
    resizingPhotoStatus: 'Preparing photo...',
    readLabelButton: 'Continue',
    readingLabelStatus: 'Reading label...',
    validationSelectCropPest: 'Select a crop and pest.',
    validationPlotAcres: 'Enter a valid plot size in acres.',
    validationTankLitres: 'Enter a valid sprayer tank size in litres.',
    validationPhotoRequired: 'Add a clear photo of the pesticide bottle label.',
    step2Title: 'Confirm bottle label',
    step2Subtitle:
      'Verify that the printed active ingredient, percentage, and code match the bottle. Retake if anything differs.',
    printedCompositionLabel: 'Printed composition',
    activeIngredientsLabel: 'Active ingredients',
    formulationCodeLabel: 'Formulation',
    notDetectedValue: 'Not detected',
    notPesticideWarning: 'This photo does not appear to be a pesticide label.',
    unreadableWarning:
      'Label text is unclear. Retake a sharper, closer photo before continuing.',
    confirmLabelButton: 'Confirm & calculate dose',
    calculatingDoseStatus: 'Calculating dose...',
    retakePhotoButton: 'Retake photo',
    backToInputsButton: 'Back',
    approvedHeading: 'Approved dose & mixing plan',
    approvedStatusBadge: 'Approved',
    refusedHeading: 'No dose can be given',
    refusedStatusBadge: 'Refused',
    askOfficerCallout: 'Ask your agriculture officer.',
    totalProductLabel: 'Total product',
    waitingPeriodLabel: 'Pre-harvest wait',
    daySingular: 'day',
    daysUnit: 'days',
    granuleNoWaterNotice: 'Granule formulation — apply directly without mixing in water.',
    higherWaterPlanHeading: 'Higher-water plan',
    lowerWaterPlanHeading: 'Lower-water plan',
    spokenPlanNote: 'Spoken in audio',
    waterRateLabel: 'Water rate',
    perHectareSuffix: 'L/ha',
    totalWaterForPlotLabel: 'Total water',
    fullTankSingular: 'Full tank',
    fullTanksLabel: 'Full tanks',
    eachFullTankMixLabel: 'Per full tank',
    lastPartTankLabel: 'Last partial tank',
    spokenGuidanceLabel: 'Voice guidance',
    nativeReviewNote: '',
    playAudioButton: 'Play audio',
    loadingAudioStatus: 'Loading audio...',
    stopAudioButton: 'Stop audio',
    audioErrorFallback: 'Audio playback unavailable. Follow the written plan below.',
    startOverButton: 'Check another bottle',
    sourcePrefix: 'Source',
    refusalReasonTitles: {
      data_unavailable: 'Official approved pesticide data is not loaded yet.',
      banned_ingredient: 'This active ingredient is on the banned or restricted list.',
      not_pesticide_label: 'This photo does not show a pesticide bottle label.',
      label_unreadable: 'The label text could not be read clearly.',
      composition_mismatch: 'Printed ingredient name and percentage could not be verified.',
      pest_not_sure: 'Pest or disease is not confirmed.',
      unapproved_use: 'Not approved in official records for this crop and pest.',
      invalid_farm_input: 'Plot size or sprayer tank size is invalid.',
    },
  },
  kn: {
    appSubtitle: 'ಕೀಟನಾಶಕ ಲೇಬಲ್ ಪರಿಶೀಲನೆ ಮತ್ತು ಪ್ರಮಾಣ ಲೆಕ್ಕಾಚಾರ',
    languageSelectorLabel: 'ಭಾಷೆ',
    switchLanguageLabel: 'हिन्दी',
    toggleDarkModeLabel: 'ಡಾರ್ಕ್ ಮೋಡ್',
    toggleLightModeLabel: 'ಲೈಟ್ ಮೋಡ್',
    stepCropPlotLabel: 'ಬೆಳೆ ಮತ್ತು ಜಮೀನು',
    stepPhotoLabel: 'ಫೋಟೋ',
    stepResultLabel: 'ಫಲಿತಾಂಶ',
    chooseLanguageTitle: 'ಭಾಷೆ',
    chooseLanguageHint:
      'ಬಾಟಲಿ ಲೇಬಲ್ ಓದಿ ಅಧಿಕೃತ ಪಟ್ಟಿಯ ಪ್ರಕಾರ ಸರಿಯಾದ ಪ್ರಮಾಣ ತಿಳಿಯಿರಿ.',
    dataNotReadyBanner:
      'ಅಧಿಕೃತ CIB&RC ಅನುಮೋದಿತ ಪಟ್ಟಿ ಇನ್ನೂ ಸೇರಿಸಲಾಗಿಲ್ಲ. ಪರಿಶೀಲಿತ ಮಾಹಿತಿ ಇಲ್ಲದೆ ಯಾವುದೇ ಪ್ರಮಾಣ ನೀಡಲಾಗುವುದಿಲ್ಲ.',
    retryLabel: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    dismissLabel: 'ಮುಚ್ಚಿ',
    // Needs native-speaker review (Kannada voice input UI copy)
    voiceInputTitle: 'ಮಾತಿನ ಮೂಲಕ ವಿವರ ತುಂಬಿ',
    voiceInputHint: 'ಬೆಳೆ, ಕೀಟ, ಎಕರೆ ಮತ್ತು ಟ್ಯಾಂಕ್ ಅಳತೆ ಹೇಳಿ (15 ಸೆಕೆಂಡ್ ಒಳಗೆ).',
    voiceStartButton: 'ಮಾತನಾಡಿ',
    voiceStopButton: 'ನಿಲ್ಲಿಸಿ ಮತ್ತು ತುಂಬಿ',
    voiceCancelButton: 'ರದ್ದು',
    voiceRecordingStatus: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ',
    voiceParsingStatus: 'ವಿವರ ತುಂಬುತ್ತಿದೆ...',
    voiceHeardPrefix: 'ಕೇಳಿಸಿದ್ದು',
    voiceReviewHint: 'ಕೆಳಗೆ ತುಂಬಿದ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ಬಾಟಲಿ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    voiceNothingHeardError: 'ಬೆಳೆ, ಕೀಟ, ಎಕರೆ ಅಥವಾ ಟ್ಯಾಂಕ್ ವಿವರ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ.',
    voiceUnsupportedError: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ರೆಕಾರ್ಡಿಂಗ್ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ.',
    voicePermissionDeniedError: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ.',
    voiceTooLargeError: 'ರೆಕಾರ್ಡಿಂಗ್ ತುಂಬಾ ದೊಡ್ಡದಾಗಿದೆ. 15 ಸೆಕೆಂಡ್ ಒಳಗೆ ಮಾತನಾಡಿ.',
    voiceParseFailedError: 'ಧ್ವನಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಮಾತನಾಡಿ ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ.',
    step1Title: 'ಬೆಳೆ, ಜಮೀನು ಮತ್ತು ಬಾಟಲಿ ಫೋಟೋ',
    cropLabel: 'ಬೆಳೆ',
    crops: {
      rice: 'ಭತ್ತ (Rice)',
      cotton: 'ಹತ್ತಿ (Cotton)',
    },
    pestLabel: 'ಕೀಟ ಅಥವಾ ರೋಗ',
    pestSearchPlaceholder: 'ಕೀಟ ಅಥವಾ ರೋಗ ಹುಡುಕಿ...',
    pestNoMatches: 'ಯಾವುದೇ ಕೀಟ ಕಂಡುಬಂದಿಲ್ಲ',
    pestOtherOption: 'ಇತರೆ / ಖಚಿತವಿಲ್ಲ (Other / not sure)',
    plotAcresLabel: 'ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ',
    acreSingular: 'ಎಕರೆ',
    acresUnit: 'ಎಕರೆ',
    tankLitresLabel: 'ಸ್ಪ್ರೇಯರ್ ಟ್ಯಾಂಕ್',
    litresUnit: 'ಲೀ',
    customOption: 'ಇತರೆ',
    customPlaceholder: 'ಸಂಖ್ಯೆ',
    photoLabel: 'ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ',
    photoHint: 'ಮುದ್ರಿತ ಘಟಕಾಂಶ, ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಮತ್ತು ಕೋಡ್ ಸ್ಪಷ್ಟವಾಗಿ ಕಾಣುವಂತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    takePhotoButton: 'ಫೋಟೋ ತೆಗೆಯಿರಿ',
    chooseGalleryButton: 'ಗ್ಯಾಲರಿ',
    changePhotoButton: 'ಬೇರೆ ಫೋಟೋ',
    removePhotoButton: 'ತೆಗೆದುಹಾಕಿ',
    resizingPhotoStatus: 'ಫೋಟೋ ಸಿದ್ಧವಾಗುತ್ತಿದೆ...',
    readLabelButton: 'ಮುಂದುವರಿಸಿ',
    readingLabelStatus: 'ಲೇಬಲ್ ಓದಲಾಗುತ್ತಿದೆ...',
    validationSelectCropPest: 'ದಯವಿಟ್ಟು ಬೆಳೆ ಮತ್ತು ಕೀಟವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    validationPlotAcres: 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಎಕರೆ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.',
    validationTankLitres: 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಟ್ಯಾಂಕ್ ಲೀಟರ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.',
    validationPhotoRequired: 'ದಯವಿಟ್ಟು ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    step2Title: 'ಬಾಟಲಿ ಲೇಬಲ್ ದೃಢೀಕರಿಸಿ',
    step2Subtitle:
      'ಬಾಟಲಿಯ ಮೇಲೆ ಮುದ್ರಿತ ಹೆಸರು ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಕೆಳಗಿನಂತೆ ಇದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ. ತಪ್ಪಾಗಿದ್ದರೆ ಹೊಸ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    printedCompositionLabel: 'ಮುದ್ರಿತ ಸಂಯೋಜನೆ',
    activeIngredientsLabel: 'ಸಕ್ರಿಯ ಘಟಕಾಂಶಗಳು',
    formulationCodeLabel: 'ವಿಧಾನ ಕೋಡ್',
    notDetectedValue: 'ಕಂಡುಬಂದಿಲ್ಲ',
    notPesticideWarning: 'ಇದು ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ ಅಲ್ಲ ಎಂದು ಕಂಡುಬಂದಿದೆ.',
    unreadableWarning:
      'ಲೇಬಲ್ ಅಕ್ಷರಗಳು ಅಸ್ಪಷ್ಟವಾಗಿವೆ. ಹೊಸ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    confirmLabelButton: 'ಸರಿಯಾಗಿದೆ — ಪ್ರಮಾಣ ಲೆಕ್ಕ ಹಾಕಿ',
    calculatingDoseStatus: 'ಲೆಕ್ಕ ಹಾಕಲಾಗುತ್ತಿದೆ...',
    retakePhotoButton: 'ಹೊಸ ಫೋಟೋ ತೆಗೆಯಿರಿ',
    backToInputsButton: 'ಹಿಂದಕ್ಕೆ',
    approvedHeading: 'ಅನುಮೋದಿತ ಪ್ರಮಾಣ ಮತ್ತು ಬೆರೆಸುವ ವಿಧಾನ',
    approvedStatusBadge: 'ಅನುಮೋದಿತ',
    refusedHeading: 'ಯಾವುದೇ ಪ್ರಮಾಣ ನೀಡಲಾಗುವುದಿಲ್ಲ',
    refusedStatusBadge: 'ನಿರಾಕರಿಸಲಾಗಿದೆ',
    askOfficerCallout: 'ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
    totalProductLabel: 'ಒಟ್ಟು ಔಷಧ',
    waitingPeriodLabel: 'ಕಟಾವಿಗೆ ಮುನ್ನ ಕಾಯುವಿಕೆ',
    daySingular: 'ದಿನ',
    daysUnit: 'ದಿನಗಳು',
    granuleNoWaterNotice: 'ಹರಳು (Granule) ಕೀಟನಾಶಕ — ನೀರಿನಲ್ಲಿ ಬೆರೆಸುವಂತಿಲ್ಲ.',
    higherWaterPlanHeading: 'ಹೆಚ್ಚು ನೀರಿನ ವಿಧಾನ',
    lowerWaterPlanHeading: 'ಕಡಿಮೆ ನೀರಿನ ವಿಧಾನ',
    spokenPlanNote: 'ಧ್ವನಿ ಸಂದೇಶದಲ್ಲಿ ಬಳಸಲಾಗಿದೆ',
    waterRateLabel: 'ನೀರಿನ ದರ',
    perHectareSuffix: 'ಲೀ/ಹೆಕ್ಟೇರ್',
    totalWaterForPlotLabel: 'ಒಟ್ಟು ನೀರು',
    fullTankSingular: 'ತುಂಬಿದ ಟ್ಯಾಂಕ್',
    fullTanksLabel: 'ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗಳು',
    eachFullTankMixLabel: 'ಪ್ರತಿ ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗೆ',
    lastPartTankLabel: 'ಕೊನೆಯ ಟ್ಯಾಂಕ್',
    spokenGuidanceLabel: 'ಸೂಚನೆ (ಕನ್ನಡ)',
    nativeReviewNote: 'ಸ್ಥಳೀಯ ಭಾಷಾ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ',
    playAudioButton: 'ಧ್ವನಿ ಕೇಳಿ',
    loadingAudioStatus: 'ಧ್ವನಿ ಸಿದ್ಧವಾಗುತ್ತಿದೆ...',
    stopAudioButton: 'ನಿಲ್ಲಿಸಿ',
    audioErrorFallback: 'ಧ್ವನಿ ಪ್ಲೇ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮೇಲಿನ ಪಠ್ಯವನ್ನು ಓದಿ.',
    startOverButton: 'ಮತ್ತೊಂದು ಬಾಟಲಿ ಪರಿಶೀಲಿಸಿ',
    sourcePrefix: 'ಮೂಲ',
    refusalReasonTitles: {
      data_unavailable: 'ಅಧಿಕೃತ ಅನುಮೋದಿತ ಮಾಹಿತಿ ಪಟ್ಟಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',
      banned_ingredient: 'ಈ ಕೀಟನಾಶಕದ ಘಟಕಾಂಶವು ನಿಷೇಧಿತ ಅಥವಾ ನಿರ್ಬಂಧಿತ ಪಟ್ಟಿಯಲ್ಲಿದೆ.',
      not_pesticide_label: 'ಈ ಫೋಟೋ ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಆಗಿಲ್ಲ.',
      label_unreadable: 'ಲೇಬಲ್ ಸ್ಪಷ್ಟವಾಗಿ ಓದಲಾಗುತ್ತಿಲ್ಲ.',
      composition_mismatch: 'ಮುದ್ರಿತ ಘಟಕಾಂಶ ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.',
      pest_not_sure: 'ಕೀಟ ಅಥವಾ ರೋಗದ ಹೆಸರು ಖಚಿತವಾಗಿಲ್ಲ.',
      unapproved_use: 'ಈ ಬೆಳೆ ಮತ್ತು ಕೀಟಕ್ಕೆ ಈ ಕೀಟನಾಶಕ ಅನುಮೋದಿತ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ.',
      invalid_farm_input: 'ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ ಅಥವಾ ಟ್ಯಾಂಕ್ ಅಳತೆ ಸರಿಯಾಗಿಲ್ಲ.',
    },
  },
  hi: {
    appSubtitle: 'कीटनाशक लेबल जाँच और मात्रा गणना',
    languageSelectorLabel: 'भाषा',
    switchLanguageLabel: 'ಕನ್ನಡ',
    toggleDarkModeLabel: 'डार्क मोड',
    toggleLightModeLabel: 'लाइट मोड',
    stepCropPlotLabel: 'फसल और खेत',
    stepPhotoLabel: 'फोटो',
    stepResultLabel: 'परिणाम',
    chooseLanguageTitle: 'भाषा',
    chooseLanguageHint:
      'बोतल के लेबल की फोटो लें और आधिकारिक सूची के अनुसार सही मात्रा जानें।',
    dataNotReadyBanner:
      'आधिकारिक CIB&RC स्वीकृत सूची अभी उपलब्ध नहीं है। सत्यापित डेटा के बिना कोई मात्रा नहीं दी जाएगी।',
    retryLabel: 'पुनः प्रयास',
    dismissLabel: 'बंद करें',
    // Needs native-speaker review (Hindi voice input UI copy)
    voiceInputTitle: 'बोलकर विवरण भरें',
    voiceInputHint: 'फसल, कीट, एकड़ और टैंक का आकार बोलें (15 सेकंड तक)।',
    voiceStartButton: 'बोलें',
    voiceStopButton: 'रोकें और भरें',
    voiceCancelButton: 'रद्द करें',
    voiceRecordingStatus: 'सुन रहा है',
    voiceParsingStatus: 'विवरण भरा जा रहा है...',
    voiceHeardPrefix: 'सुना गया',
    voiceReviewHint: 'नीचे भरे गए विवरण जाँच लें, फिर बोतल की फोटो लें।',
    voiceNothingHeardError: 'फसल, कीट, एकड़ या टैंक का विवरण नहीं सुनाई दिया। फिर बोलें या नीचे चुनें।',
    voiceUnsupportedError: 'इस ब्राउज़र में वॉइस रिकॉर्डिंग उपलब्ध नहीं है। कृपया नीचे चुनें।',
    voicePermissionDeniedError: 'माइक्रोफ़ोन की अनुमति नहीं मिली। अनुमति दें या नीचे चुनें।',
    voiceTooLargeError: 'रिकॉर्डिंग बहुत लंबी है। कृपया 15 सेकंड के अंदर बोलें।',
    voiceParseFailedError: 'आवाज़ समझ नहीं आई। फिर बोलें या नीचे चुनें।',
    step1Title: 'फसल, खेत और बोतल की फोटो',
    cropLabel: 'फसल',
    crops: {
      rice: 'धान (Rice)',
      cotton: 'कपास (Cotton)',
    },
    pestLabel: 'कीट या रोग',
    pestSearchPlaceholder: 'कीट या रोग खोजें...',
    pestNoMatches: 'कोई कीट नहीं मिला',
    pestOtherOption: 'अन्य / पक्का नहीं (Other / not sure)',
    plotAcresLabel: 'खेत का आकार',
    acreSingular: 'एकड़',
    acresUnit: 'एकड़',
    tankLitresLabel: 'स्प्रेयर टैंक',
    litresUnit: 'लीटर',
    customOption: 'अन्य',
    customPlaceholder: 'संख्या',
    photoLabel: 'बोतल के लेबल की फोटो',
    photoHint: 'छपे हुए घटक, प्रतिशत मात्रा और फॉर्मूलेशन कोड साफ दिखाई दें।',
    takePhotoButton: 'फोटो लें',
    chooseGalleryButton: 'गैलरी',
    changePhotoButton: 'फोटो बदलें',
    removePhotoButton: 'हटाएँ',
    resizingPhotoStatus: 'फोटो तैयार हो रही है...',
    readLabelButton: 'आगे बढ़ें',
    readingLabelStatus: 'लेबल पढ़ा जा रहा है...',
    validationSelectCropPest: 'कृपया फसल और कीट चुनें।',
    validationPlotAcres: 'कृपया सही एकड़ संख्या दर्ज करें।',
    validationTankLitres: 'कृपया सही टैंक लीटर संख्या दर्ज करें।',
    validationPhotoRequired: 'कृपया कीटनाशक बोतल के लेबल की फोटो लें।',
    step2Title: 'बोतल के लेबल की पुष्टि करें',
    step2Subtitle:
      'जाँचें कि छपा रासायनिक नाम और प्रतिशत बोतल से मेल खाता है। गलत होने पर नई फोटो लें।',
    printedCompositionLabel: 'छपी हुई संरचना',
    activeIngredientsLabel: 'सक्रिय घटक',
    formulationCodeLabel: 'फॉर्मूलेशन कोड',
    notDetectedValue: 'नहीं मिला',
    notPesticideWarning: 'यह फोटो कीटनाशक बोतल के लेबल की नहीं लगती।',
    unreadableWarning: 'लेबल साफ नहीं पढ़ा जा सका। कृपया नई और साफ फोटो लें।',
    confirmLabelButton: 'पुष्टि करें और मात्रा जानें',
    calculatingDoseStatus: 'गणना हो रही है...',
    retakePhotoButton: 'नई फोटो लें',
    backToInputsButton: 'वापस',
    approvedHeading: 'स्वीकृत मात्रा और घोल विधि',
    approvedStatusBadge: 'स्वीकृत',
    refusedHeading: 'कोई मात्रा नहीं दी जा सकती',
    refusedStatusBadge: 'अस्वीकृत',
    askOfficerCallout: 'अपने कृषि अधिकारी से पूछें।',
    totalProductLabel: 'कुल दवा',
    waitingPeriodLabel: 'कटाई पूर्व प्रतीक्षा',
    daySingular: 'दिन',
    daysUnit: 'दिन',
    granuleNoWaterNotice: 'दानेदार (Granule) दवा — इसे पानी में न मिलाएं।',
    higherWaterPlanHeading: 'अधिक पानी वाली विधि',
    lowerWaterPlanHeading: 'कम पानी वाली विधि',
    spokenPlanNote: 'ऑडियो संदेश में शामिल',
    waterRateLabel: 'पानी की दर',
    perHectareSuffix: 'लीटर/हेक्टेयर',
    totalWaterForPlotLabel: 'कुल पानी',
    fullTankSingular: 'पूरा टैंक',
    fullTanksLabel: 'पूरे टैंक',
    eachFullTankMixLabel: 'प्रति पूरे टैंक में',
    lastPartTankLabel: 'आखिरी टैंक',
    spokenGuidanceLabel: 'संदेश (हिन्दी)',
    nativeReviewNote: 'मूल भाषी समीक्षा आवश्यक',
    playAudioButton: 'आवाज़ सुनें',
    loadingAudioStatus: 'ऑडियो तैयार हो रहा है...',
    stopAudioButton: 'रोकें',
    audioErrorFallback: 'ऑडियो नहीं चल सका। कृपया ऊपर लिखा संदेश पढ़ें।',
    startOverButton: 'दूसरी बोतल जाँचें',
    sourcePrefix: 'स्रोत',
    refusalReasonTitles: {
      data_unavailable: 'आधिकारिक स्वीकृत डेटा सूची अभी उपलब्ध नहीं है।',
      banned_ingredient: 'इस कीटनाशक का घटक प्रतिबंधित या नियंत्रित सूची में है।',
      not_pesticide_label: 'यह फोटो कीटनाशक के लेबल की नहीं है।',
      label_unreadable: 'लेबल साफ तौर पर पढ़ा नहीं जा सका।',
      composition_mismatch: 'छपी संरचना और प्रतिशत मात्रा मेल नहीं खा रही है।',
      pest_not_sure: 'कीट या रोग की पहचान निश्चित नहीं है।',
      unapproved_use: 'इस फसल और कीट के लिए यह कीटनाशक स्वीकृत सूची में नहीं है।',
      invalid_farm_input: 'खेत का आकार या टैंक का माप सही नहीं है।',
    },
  },
};

/**
 * Formats an acre quantity with grammatically correct singular/plural unit text
 * (e.g. "1 acre" vs "0.5 acres", "2 acres" in English).
 */
export function formatAcresLabel(value: number, strings: LocalizedStrings): string {
  const unit = Math.abs(value - 1) < 1e-6 ? strings.acreSingular : strings.acresUnit;
  return `${value} ${unit}`;
}

/**
 * Formats a waiting period in days with grammatically correct singular/plural unit text.
 */
export function formatDaysLabel(days: number, strings: LocalizedStrings): string {
  const rounded = Math.round(days);
  const unit = rounded === 1 ? strings.daySingular : strings.daysUnit;
  return `${rounded} ${unit}`;
}

/**
 * Returns the localized label for 1 full tank vs multiple full tanks.
 */
export function getFullTanksHeading(count: number, strings: LocalizedStrings): string {
  return count === 1 ? strings.fullTankSingular : strings.fullTanksLabel;
}

/**
 * Returns localized UI strings for the selected language.
 */
export function getStrings(language: SupportedLanguage): LocalizedStrings {
  return UI_STRINGS[language];
}
