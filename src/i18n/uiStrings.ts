/**
 * Kannada (kn) and Hindi (hi) UI copy dictionary for LabelBol.
 * NOTE: ALL KANNADA AND HINDI UI STRINGS NEED REVIEW BY A NATIVE SPEAKER.
 * Use cases: Provides localized labels for the single-column farmer flow while
 * keeping pesticide chemical names, percentage strengths, and formulation codes
 * in English exactly as printed on pesticide bottles.
 */

import type {
  RefusalReasonCode,
  SupportedCrop,
  SupportedLanguage,
} from '../shared/types.ts';

export interface LocalizedStrings {
  appSubtitle: string;
  languageSelectorLabel: string;
  switchLanguageLabel: string;
  chooseLanguageTitle: string;
  chooseLanguageHint: string;
  dataNotReadyBanner: string;
  step1Title: string;
  cropLabel: string;
  crops: Record<SupportedCrop, string>;
  pestLabel: string;
  pestOtherOption: string;
  plotAcresLabel: string;
  acresUnit: string;
  tankLitresLabel: string;
  litresUnit: string;
  customOption: string;
  customPlaceholder: string;
  photoLabel: string;
  takePhotoButton: string;
  changePhotoButton: string;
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
  refusedHeading: string;
  askOfficerCallout: string;
  totalProductLabel: string;
  waitingPeriodLabel: string;
  daysUnit: string;
  granuleNoWaterNotice: string;
  higherWaterPlanHeading: string;
  lowerWaterPlanHeading: string;
  spokenPlanNote: string;
  waterRateLabel: string;
  perHectareSuffix: string;
  totalWaterForPlotLabel: string;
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
    languageSelectorLabel: 'Select language',
    switchLanguageLabel: 'English',
    chooseLanguageTitle: 'Select Language',
    chooseLanguageHint:
      'Take a photo of the bottle label to check the approved dose from official records.',
    dataNotReadyBanner:
      'Official CIB&RC approved data tables are not loaded yet. No dose can be given until official data is added.',
    step1Title: '1. Crop, Plot & Bottle Photo',
    cropLabel: 'Select crop',
    crops: {
      rice: 'Rice',
      cotton: 'Cotton',
    },
    pestLabel: 'Select pest / disease',
    pestOtherOption: 'Other / not sure',
    plotAcresLabel: 'Plot size (acres)',
    acresUnit: 'acres',
    tankLitresLabel: 'Sprayer tank size (litres)',
    litresUnit: 'L',
    customOption: 'Custom',
    customPlaceholder: 'Enter number',
    photoLabel: 'Pesticide bottle label photo',
    takePhotoButton: 'Take / choose label photo',
    changePhotoButton: 'Take another photo',
    resizingPhotoStatus: 'Preparing photo...',
    readLabelButton: 'Read & check label',
    readingLabelStatus: 'Reading label, please wait...',
    validationSelectCropPest: 'Please select a crop and pest.',
    validationPlotAcres: 'Please enter a valid plot size in acres.',
    validationTankLitres: 'Please enter a valid sprayer tank size in litres.',
    validationPhotoRequired: 'Please take or choose a photo of the pesticide bottle label.',
    step2Title: '2. Confirm Bottle Label',
    step2Subtitle:
      'Check that the printed chemical name and percentage below match the bottle. If anything is wrong, retake the photo.',
    printedCompositionLabel: 'Printed Composition Text',
    activeIngredientsLabel: 'Active Ingredients',
    formulationCodeLabel: 'Formulation Code',
    notDetectedValue: 'Not clearly detected',
    notPesticideWarning: 'This photo does not appear to be a pesticide bottle label.',
    unreadableWarning:
      'The label text is unclear. Please retake a sharper, closer photo.',
    confirmLabelButton: 'Looks right — calculate dose',
    calculatingDoseStatus: 'Checking safety and calculating...',
    retakePhotoButton: 'Not right — retake photo',
    backToInputsButton: 'Go back',
    approvedHeading: 'Approved Dose & Mixing Plan',
    refusedHeading: 'No Dose Can Be Given',
    askOfficerCallout: 'Please ask your agriculture officer.',
    totalProductLabel: 'Total product needed',
    waitingPeriodLabel: 'Waiting period before harvest',
    daysUnit: 'days',
    granuleNoWaterNotice: 'This is a granule formulation — do not mix in water.',
    higherWaterPlanHeading: 'Higher-water mixing plan',
    lowerWaterPlanHeading: 'Lower-water mixing plan',
    spokenPlanNote: 'Used in audio guidance',
    waterRateLabel: 'Water rate',
    perHectareSuffix: 'L/ha',
    totalWaterForPlotLabel: 'Total water for plot',
    fullTanksLabel: 'Full tanks',
    eachFullTankMixLabel: 'Product per full tank',
    lastPartTankLabel: 'Last tank (remaining water)',
    spokenGuidanceLabel: 'Guidance (English)',
    nativeReviewNote: '',
    playAudioButton: 'Play Audio',
    loadingAudioStatus: 'Preparing audio...',
    stopAudioButton: 'Stop Audio',
    audioErrorFallback: 'Audio playback is unavailable. Please read the guidance shown above.',
    startOverButton: 'Check another bottle',
    sourcePrefix: 'Source',
    refusalReasonTitles: {
      data_unavailable: 'Official approved pesticide data tables are not available yet.',
      banned_ingredient: 'This pesticide ingredient is on the banned or restricted list.',
      not_pesticide_label: 'This photo does not show a pesticide bottle label.',
      label_unreadable: 'The label could not be read clearly.',
      composition_mismatch: 'The printed ingredient name and strength percentage could not be verified.',
      pest_not_sure: 'The pest or disease is not certain.',
      unapproved_use: 'This pesticide is not in the official approved list for the selected crop and pest.',
      invalid_farm_input: 'The plot size or sprayer tank size is not valid.',
    },
  },
  kn: {
    appSubtitle: 'ಕೀಟನಾಶಕ ಲೇಬಲ್ ಪರಿಶೀಲನೆ ಮತ್ತು ಪ್ರಮಾಣ ಲೆಕ್ಕಾಚಾರ',
    languageSelectorLabel: 'ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ',
    switchLanguageLabel: 'हिन्दी',
    chooseLanguageTitle: 'ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ / भाषा चुनें',
    chooseLanguageHint:
      'ಬಾಟಲಿ ಲೇಬಲ್ ಓದಿ ಅಧಿಕೃತ ಪಟ್ಟಿಯ ಪ್ರಕಾರ ಸರಿಯಾದ ಪ್ರಮಾಣ ತಿಳಿಯಿರಿ.',
    dataNotReadyBanner:
      'ಅಧಿಕೃತ CIB&RC ಅನುಮೋದಿತ ಪಟ್ಟಿ ಇನ್ನೂ ಸೇರಿಸಲಾಗಿಲ್ಲ. ಪರೀಕ್ಷೆಯ ಹೊರತು ಯಾವುದೇ ಪ್ರಮಾಣ ನೀಡಲಾಗುವುದಿಲ್ಲ.',
    step1Title: '1. ಬೆಳೆ, ಜಮೀನು ಮತ್ತು ಬಾಟಲಿ ಫೋಟೋ',
    cropLabel: 'ಬೆಳೆ ಆಯ್ಕೆಮಾಡಿ',
    crops: {
      rice: 'ಭತ್ತ (Rice)',
      cotton: 'ಹತ್ತಿ (Cotton)',
    },
    pestLabel: 'ಕೀಟ / ರೋಗ ಆಯ್ಕೆಮಾಡಿ',
    pestOtherOption: 'ಇತರೆ / ಖಚಿತವಿಲ್ಲ (other / not sure)',
    plotAcresLabel: 'ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ (ಎಕರೆ)',
    acresUnit: 'ಎಕರೆ',
    tankLitresLabel: 'ಸ್ಪ್ರೇಯರ್ ಟ್ಯಾಂಕ್ ಅಳತೆ (ಲೀಟರ್)',
    litresUnit: 'ಲೀ',
    customOption: 'ಇತರೆ ಸಂಖ್ಯೆ',
    customPlaceholder: 'ಸಂಖ್ಯೆ ನಮೂದಿಸಿ',
    photoLabel: 'ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ',
    takePhotoButton: 'ಲೇಬಲ್ ಫೋಟೋ ತೆಗೆಯಿರಿ / ಆಯ್ಕೆಮಾಡಿ',
    changePhotoButton: 'ಬೇರೆ ಫೋಟೋ ತೆಗೆಯಿರಿ',
    resizingPhotoStatus: 'ಫೋಟೋ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ...',
    readLabelButton: 'ಲೇಬಲ್ ಓದಿ ಪರಿಶೀಲಿಸಿ',
    readingLabelStatus: 'ಲೇಬಲ್ ಓದಲಾಗುತ್ತಿದೆ, ದಯವಿಟ್ಟು ನಿರೀಕ್ಷಿಸಿ...',
    validationSelectCropPest: 'ದಯವಿಟ್ಟು ಬೆಳೆ ಮತ್ತು ಕೀಟವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    validationPlotAcres: 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಎಕರೆ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.',
    validationTankLitres: 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಟ್ಯಾಂಕ್ ಲೀಟರ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.',
    validationPhotoRequired: 'ದಯವಿಟ್ಟು ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    step2Title: '2. ಬಾಟಲಿ ಲೇಬಲ್ ದೃಢೀಕರಿಸಿ',
    step2Subtitle:
      'ಬಾಟಲಿಯ ಮೇಲೆ ಮುದ್ರಿತ ಹೆಸರು ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಕೆಳಗಿನಂತೆ ಇದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ. ತಪ್ಪಾಗಿದ್ದರೆ ಹೊಸ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    printedCompositionLabel: 'ಮುದ್ರಿತ ಸಂಯೋಜನೆ (Composition Text)',
    activeIngredientsLabel: 'ಸಕ್ರಿಯ ಘಟಕಾಂಶಗಳು (Active Ingredients)',
    formulationCodeLabel: 'ವಿಧಾನ ಕೋಡ್ (Formulation)',
    notDetectedValue: 'ಸ್ಪಷ್ಟವಾಗಿ ಕಂಡುಬಂದಿಲ್ಲ',
    notPesticideWarning: 'ಇದು ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಫೋಟೋ ಅಲ್ಲ ಎಂದು ಕಂಡುಬಂದಿದೆ.',
    unreadableWarning:
      'ಲೇಬಲ್ ಮೇಲಿನ ಅಕ್ಷರಗಳು ಅಸ್ಪಷ್ಟವಾಗಿವೆ. ಹೊಸ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯುವುದು ಉತ್ತಮ.',
    confirmLabelButton: 'ಸರಿಯಾಗಿದೆ — ಪ್ರಮಾಣ ಲೆಕ್ಕ ಹಾಕಿ',
    calculatingDoseStatus: 'ಪರಿಶೀಲಿಸಿ ಲೆಕ್ಕ ಹಾಕಲಾಗುತ್ತಿದೆ...',
    retakePhotoButton: 'ತಪ್ಪಾಗಿದೆ — ಹೊಸ ಫೋಟೋ ತೆಗೆಯಿರಿ',
    backToInputsButton: 'ಹಿಂದಕ್ಕೆ ಹೋಗಿ',
    approvedHeading: 'ಅನುಮೋದಿತ ಪ್ರಮಾಣ ಮತ್ತು ಬೆರೆಸುವ ವಿಧಾನ',
    refusedHeading: 'ಯಾವುದೇ ಪ್ರಮಾಣ ನೀಡಲಾಗುವುದಿಲ್ಲ',
    askOfficerCallout: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ (Ask your agriculture officer).',
    totalProductLabel: 'ಒಟ್ಟು ಬೇಕಾಗುವ ಔಷಧ',
    waitingPeriodLabel: 'ಕಟಾವಿಗೆ ಮುನ್ನ ಕಾಯಬೇಕಾದ ಅವಧಿ',
    daysUnit: 'ದಿನಗಳು',
    granuleNoWaterNotice: 'ಇದು ಹರಳು (Granule) ಕೀಟನಾಶಕ — ನೀರಿನಲ್ಲಿ ಬೆರೆಸುವಂತಿಲ್ಲ.',
    higherWaterPlanHeading: 'ಹೆಚ್ಚು ನೀರಿನ ಬೆರೆಸುವ ವಿಧಾನ',
    lowerWaterPlanHeading: 'ಕಡಿಮೆ ನೀರಿನ ಬೆರೆಸುವ ವಿಧಾನ',
    spokenPlanNote: 'ಧ್ವನಿ ಸಂದೇಶದಲ್ಲಿ ಬಳಸಿದ ವಿಧಾನ',
    waterRateLabel: 'ನೀರಿನ ಪ್ರಮಾಣ',
    perHectareSuffix: 'ಲೀ/ಹೆಕ್ಟೇರ್',
    totalWaterForPlotLabel: 'ಜಮೀನಿಗೆ ಒಟ್ಟು ನೀರು',
    fullTanksLabel: 'ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗಳು',
    eachFullTankMixLabel: 'ಪ್ರತಿ ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗೆ ಔಷಧ',
    lastPartTankLabel: 'ಕೊನೆಯ ಟ್ಯಾಂಕ್ (ಉಳಿದ ನೀರು)',
    spokenGuidanceLabel: 'ಸೂಚನೆ (ಕನ್ನಡ)',
    nativeReviewNote: 'ಸ್ಥಳೀಯ ಭಾಷಾ ತಜ್ಞರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ (Needs native-speaker review)',
    playAudioButton: 'ಧ್ವನಿ ಕೇಳಿ (Play)',
    loadingAudioStatus: 'ಧ್ವನಿ ಸಿದ್ಧವಾಗುತ್ತಿದೆ...',
    stopAudioButton: 'ನಿಲ್ಲಿಸಿ (Stop)',
    audioErrorFallback: 'ಧ್ವನಿ ಪ್ಲೇ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೇಲಿನ ಪಠ್ಯವನ್ನು ಓದಿ.',
    startOverButton: 'ಮತ್ತೊಂದು ಬಾಟಲಿ ಪರಿಶೀಲಿಸಿ',
    sourcePrefix: 'ಮೂಲ',
    refusalReasonTitles: {
      data_unavailable: 'ಅಧಿಕೃತ ಅನುಮೋದಿತ ಮಾಹಿತಿ ಪಟ್ಟಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',
      banned_ingredient: 'ಈ ಕೀಟನಾಶಕದ ಘಟಕಾಂಶವು ನಿಷೇಧಿತ ಅಥವಾ ನಿರ್ಬಂಧಿತ ಪಟ್ಟಿಯಲ್ಲಿದೆ.',
      not_pesticide_label: 'ಈ ಫೋಟೋ ಕೀಟನಾಶಕ ಬಾಟಲಿ ಲೇಬಲ್ ಆಗಿಲ್ಲ.',
      label_unreadable: 'ಲೇಬಲ್ ಸ್ಪಷ್ಟವಾಗಿ ಓದಲಾಗುತ್ತಿಲ್ಲ.',
      composition_mismatch: 'ಮುದ್ರಿತ ಘಟಕಾಂಶ ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಸ್ಪಷ್ಟವಾಗಿ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.',
      pest_not_sure: 'ಕೀಟ ಅಥವಾ ರೋಗದ ಹೆಸರು ಖಚಿತವಾಗಿಲ್ಲ.',
      unapproved_use: 'ಆಯ್ಕೆಮಾಡಿದ ಬೆಳೆ ಮತ್ತು ಕೀಟಕ್ಕೆ ಈ ಕೀಟನಾಶಕ ಅನುಮೋದಿತ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ.',
      invalid_farm_input: 'ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ ಅಥವಾ ಟ್ಯಾಂಕ್ ಅಳತೆ ಸರಿಯಾಗಿಲ್ಲ.',
    },
  },
  hi: {
    appSubtitle: 'कीटनाशक लेबल जाँच और मात्रा गणना',
    languageSelectorLabel: 'भाषा चुनें',
    switchLanguageLabel: 'ಕನ್ನಡ',
    chooseLanguageTitle: 'भाषा चुनें / ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    chooseLanguageHint:
      'बोतल के लेबल की फोटो लें और आधिकारिक सूची के अनुसार सही मात्रा जानें।',
    dataNotReadyBanner:
      'आधिकारिक CIB&RC स्वीकृत सूची अभी जोड़ी नहीं गई है। परीक्षण डेटा के बिना कोई मात्रा नहीं दी जाएगी।',
    step1Title: '1. फसल, खेत और बोतल की फोटो',
    cropLabel: 'फसल चुनें',
    crops: {
      rice: 'धान (Rice)',
      cotton: 'कपास (Cotton)',
    },
    pestLabel: 'कीट / रोग चुनें',
    pestOtherOption: 'अन्य / पक्का नहीं (other / not sure)',
    plotAcresLabel: 'खेत का आकार (एकड़)',
    acresUnit: 'एकड़',
    tankLitresLabel: 'स्प्रेयर टैंक का आकार (लीटर)',
    litresUnit: 'लीटर',
    customOption: 'अन्य संख्या',
    customPlaceholder: 'संख्या लिखें',
    photoLabel: 'कीटनाशक बोतल के लेबल की फोटो',
    takePhotoButton: 'लेबल की फोटो लें / चुनें',
    changePhotoButton: 'दूसरी फोटो लें',
    resizingPhotoStatus: 'फोटो तैयार की जा रही है...',
    readLabelButton: 'लेबल पढ़ें और जाँचें',
    readingLabelStatus: 'लेबल पढ़ा जा रहा है, कृपया प्रतीक्षा करें...',
    validationSelectCropPest: 'कृपया फसल और कीट चुनें।',
    validationPlotAcres: 'कृपया सही एकड़ संख्या दर्ज करें।',
    validationTankLitres: 'कृपया सही टैंक लीटर संख्या दर्ज करें।',
    validationPhotoRequired: 'कृपया कीटनाशक बोतल के लेबल की फोटो लें।',
    step2Title: '2. बोतल के लेबल की पुष्टि करें',
    step2Subtitle:
      'जाँचें कि बोतल पर छपा रासायनिक नाम और प्रतिशत नीचे दिए अनुसार सही है। यदि गलत है, तो नई फोटो लें।',
    printedCompositionLabel: 'छपी हुई संरचना (Composition Text)',
    activeIngredientsLabel: 'सक्रिय घटक (Active Ingredients)',
    formulationCodeLabel: 'फॉर्मूलेशन कोड (Formulation)',
    notDetectedValue: 'स्पष्ट रूप से नहीं मिला',
    notPesticideWarning: 'यह फोटो कीटनाशक बोतल के लेबल की नहीं लगती।',
    unreadableWarning: 'लेबल साफ नहीं पढ़ा जा सका। कृपया नई और साफ फोटो लें।',
    confirmLabelButton: 'सही है — मात्रा की गणना करें',
    calculatingDoseStatus: 'जाँच और गणना की जा रही है...',
    retakePhotoButton: 'गलत है — नई फोटो लें',
    backToInputsButton: 'वापस जाएँ',
    approvedHeading: 'स्वीकृत मात्रा और घोल बनाने की विधि',
    refusedHeading: 'कोई मात्रा नहीं दी जा सकती',
    askOfficerCallout: 'कृपया अपने कृषि अधिकारी से पूछें (Ask your agriculture officer).',
    totalProductLabel: 'कुल आवश्यक दवा',
    waitingPeriodLabel: 'कटाई से पहले प्रतीक्षा अवधि',
    daysUnit: 'दिन',
    granuleNoWaterNotice: 'यह दानेदार (Granule) दवा है — इसे पानी में न मिलाएं।',
    higherWaterPlanHeading: 'अधिक पानी वाली घोल विधि',
    lowerWaterPlanHeading: 'कम पानी वाली घोल विधि',
    spokenPlanNote: 'आवाज़ संदेश में बताई गई विधि',
    waterRateLabel: 'पानी की दर',
    perHectareSuffix: 'लीटर/हेक्टेयर',
    totalWaterForPlotLabel: 'खेत के लिए कुल पानी',
    fullTanksLabel: 'पूरे भरे टैंक',
    eachFullTankMixLabel: 'प्रति पूरे टैंक में दवा',
    lastPartTankLabel: 'आखिरी टैंक (बचा हुआ पानी)',
    spokenGuidanceLabel: 'संदेश (हिन्दी)',
    nativeReviewNote: 'मूल भाषी विशेषज्ञ द्वारा समीक्षा आवश्यक (Needs native-speaker review)',
    playAudioButton: 'आवाज़ सुनें (Play)',
    loadingAudioStatus: 'आवाज़ तैयार हो रही है...',
    stopAudioButton: 'रोकें (Stop)',
    audioErrorFallback: 'ऑडियो नहीं चल सका। कृपया ऊपर लिखा संदेश पढ़ें।',
    startOverButton: 'दूसरी बोतल जाँचें',
    sourcePrefix: 'स्रोत',
    refusalReasonTitles: {
      data_unavailable: 'आधिकारिक स्वीकृत डेटा सूची अभी उपलब्ध नहीं है।',
      banned_ingredient: 'इस कीटनाशक का घटक प्रतिबंधित या नियंत्रित सूची में है।',
      not_pesticide_label: 'यह फोटो कीटनाशक के लेबल की नहीं है।',
      label_unreadable: 'लेबल साफ तौर पर पढ़ा नहीं जा सका।',
      composition_mismatch: 'लेबल पर छपी संरचना और प्रतिशत मात्रा मेल नहीं खा रही है।',
      pest_not_sure: 'कीट या रोग की पहचान निश्चित नहीं है।',
      unapproved_use: 'चुनी गई फसल और कीट के लिए यह कीटनाशक आधिकारिक स्वीकृत सूची में नहीं है।',
      invalid_farm_input: 'खेत का आकार या टैंक का माप सही नहीं है।',
    },
  },
};

/**
 * Returns localized UI strings for the selected language.
 */
export function getStrings(language: SupportedLanguage): LocalizedStrings {
  return UI_STRINGS[language];
}
