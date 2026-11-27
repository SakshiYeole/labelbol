"""
Fixed English, Kannada, and Hindi spoken/written output templates for LabelBol.
NOTE: ALL KANNADA AND HINDI TEMPLATES BELOW NEED REVIEW BY A NATIVE SPEAKER
BEFORE FIELD USE.
"""

from __future__ import annotations

from typing import Any, Literal

from backend.core.logger import log_function_call

SupportedLanguage = Literal["en", "kn", "hi"]

CROP_NAMES: dict[SupportedLanguage, dict[str, str]] = {
    "en": {"rice": "rice", "cotton": "cotton"},
    "kn": {"rice": "ಭತ್ತ", "cotton": "ಹತ್ತಿ"},
    "hi": {"rice": "धान", "cotton": "कपास"},
}

UNIT_NAMES: dict[SupportedLanguage, dict[str, str]] = {
    "en": {"ml": "ml", "g": "g"},
    "kn": {"ml": "ಮಿಲಿಲೀಟರ್", "g": "ಗ್ರಾಂ"},
    "hi": {"ml": "मिलीलीटर", "g": "ग्राम"},
}


def format_decimal(value: float) -> str:
    """Formats a rounded decimal cleanly without trailing '.0'."""
    fixed = f"{value:.1f}"
    return fixed[:-2] if fixed.endswith(".0") else fixed


def format_amount_or_range(
    min_val: float,
    max_val: float,
    unit: str,
    language: SupportedLanguage,
) -> str:
    """Formats either a single amount or a min-max range in English, Kannada, or Hindi."""
    unit_word = UNIT_NAMES[language][unit]
    if abs(max_val - min_val) < 1e-6:
        return f"{format_decimal(min_val)} {unit_word}"
    if language == "en":
        return f"{format_decimal(min_val)} to {format_decimal(max_val)} {unit_word}"
    if language == "kn":
        return f"{format_decimal(min_val)} ರಿಂದ {format_decimal(max_val)} {unit_word}"
    return f"{format_decimal(min_val)} से {format_decimal(max_val)} {unit_word}"


def build_approved_speech_payload(
    dose: dict[str, Any],
    language: SupportedLanguage,
) -> dict[str, Any]:
    """
    Builds the fixed English, Kannada, or Hindi spoken text for an approved dose.
    Speaks ONLY the higher-water plan when water per hectare is a range.
    Kannada and Hindi payloads are marked as needing review by a native speaker.
    """
    log_function_call(
        "build_approved_speech_payload",
        {
            "language": language,
            "crop": dose["crop"],
            "isGranuleWithoutWater": dose["isGranuleWithoutWater"],
        },
    )

    crop_word = CROP_NAMES[language][dose["crop"]]
    acres_str = format_decimal(dose["plotAcres"])
    total_str = format_amount_or_range(
        dose["totalProductMin"],
        dose["totalProductMax"],
        dose["doseUnit"],
        language,
    )
    wait_str = str(round(dose["waitingDays"]))
    acre_word_en = "acre" if acres_str == "1" else "acres"
    day_word_en = "day" if wait_str == "1" else "days"

    if dose["isGranuleWithoutWater"]:
        if language == "en":
            text = (
                f"For {acres_str} {acre_word_en} of {crop_word}, you need a total of {total_str}. "
                f"Do not mix in water. Wait {wait_str} {day_word_en} before harvest."
            )
        elif language == "kn":
            text = (
                f"{acres_str} ಎಕರೆ {crop_word} ಬೆಳೆಗೆ ಒಟ್ಟು {total_str} ಔಷಧ ಬೇಕಾಗುತ್ತದೆ. "
                f"ನೀರಿನಲ್ಲಿ ಬೆರೆಸುವಂತಿಲ್ಲ. ಕಟಾವಿಗೆ ಮುನ್ನ {wait_str} ದಿನ ಕಾಯಿರಿ."
            )
        else:
            text = (
                f"{acres_str} एकड़ {crop_word} की फसल के लिए कुल {total_str} दवा लगेगी। "
                f"इसे पानी में न मिलाएं। कटाई से पहले {wait_str} दिन प्रतीक्षा करें।"
            )
        return {
            "text": text,
            "language": language,
            "needsNativeSpeakerReview": language != "en",
        }

    mixing_plans = dose["mixingPlans"]
    spoken_plan = next((p for p in mixing_plans if p.get("isSpokenPlan")), mixing_plans[0])
    tank_litres_str = format_decimal(spoken_plan["tankSizeLitres"])
    sentences: list[str] = []

    if language == "en":
        sentences.append(
            f"For {acres_str} {acre_word_en} of {crop_word}, use a total of {total_str} of product "
            f"and {format_decimal(spoken_plan['totalWaterLitres'])} litres of water."
        )
        if spoken_plan["fullTanks"] > 0:
            per_tank_str = format_amount_or_range(
                spoken_plan["perFullTankMin"],
                spoken_plan["perFullTankMax"],
                dose["doseUnit"],
                "en",
            )
            tank_noun = "tank" if spoken_plan["fullTanks"] == 1 else "tanks"
            sentences.append(
                f"For {spoken_plan['fullTanks']} full {tank_litres_str}-litre {tank_noun}, "
                f"mix {per_tank_str} per tank."
            )
        if spoken_plan["lastTank"]:
            rem_prod_str = format_amount_or_range(
                spoken_plan["lastTank"]["productMin"],
                spoken_plan["lastTank"]["productMax"],
                dose["doseUnit"],
                "en",
            )
            sentences.append(
                f"For the last tank, mix {rem_prod_str} in "
                f"{format_decimal(spoken_plan['lastTank']['waterLitres'])} litres of water."
            )
        sentences.append(f"Wait {wait_str} {day_word_en} before harvest.")
    elif language == "kn":
        sentences.append(
            f"{acres_str} ಎಕರೆ {crop_word} ಬೆಳೆಗೆ ಒಟ್ಟು {total_str} ಔಷಧ ಮತ್ತು "
            f"{format_decimal(spoken_plan['totalWaterLitres'])} ಲೀಟರ್ ನೀರು ಬಳಸಿ."
        )
        if spoken_plan["fullTanks"] > 0:
            per_tank_str = format_amount_or_range(
                spoken_plan["perFullTankMin"],
                spoken_plan["perFullTankMax"],
                dose["doseUnit"],
                "kn",
            )
            sentences.append(
                f"{tank_litres_str} ಲೀಟರ್‌ನ {spoken_plan['fullTanks']} ತುಂಬಿದ ಟ್ಯಾಂಕ್‌ಗಳಿಗೆ "
                f"ಪ್ರತಿ ಟ್ಯಾಂಕ್‌ನಲ್ಲಿ {per_tank_str} ಬೆರೆಸಿ."
            )
        if spoken_plan["lastTank"]:
            rem_prod_str = format_amount_or_range(
                spoken_plan["lastTank"]["productMin"],
                spoken_plan["lastTank"]["productMax"],
                dose["doseUnit"],
                "kn",
            )
            sentences.append(
                f"ಕೊನೆಯ ಟ್ಯಾಂಕ್‌ನಲ್ಲಿ {format_decimal(spoken_plan['lastTank']['waterLitres'])} "
                f"ಲೀಟರ್ ನೀರಿಗೆ {rem_prod_str} ಬೆರೆಸಿ."
            )
        sentences.append(f"ಕಟಾವಿಗೆ ಮುನ್ನ {wait_str} ದಿನ ಕಾಯಿರಿ.")
    else:
        sentences.append(
            f"{acres_str} एकड़ {crop_word} की फसल के लिए कुल {total_str} दवा और "
            f"{format_decimal(spoken_plan['totalWaterLitres'])} लीटर पानी का उपयोग करें।"
        )
        if spoken_plan["fullTanks"] > 0:
            per_tank_str = format_amount_or_range(
                spoken_plan["perFullTankMin"],
                spoken_plan["perFullTankMax"],
                dose["doseUnit"],
                "hi",
            )
            sentences.append(
                f"{tank_litres_str} लीटर के {spoken_plan['fullTanks']} पूरे टैंक में "
                f"प्रति टैंक {per_tank_str} मिलाएं।"
            )
        if spoken_plan["lastTank"]:
            rem_prod_str = format_amount_or_range(
                spoken_plan["lastTank"]["productMin"],
                spoken_plan["lastTank"]["productMax"],
                dose["doseUnit"],
                "hi",
            )
            sentences.append(
                f"आखिरी टैंक में {format_decimal(spoken_plan['lastTank']['waterLitres'])} "
                f"लीटर पानी में {rem_prod_str} मिलाएं।"
            )
        sentences.append(f"कटाई से पहले {wait_str} दिन प्रतीक्षा करें।")

    return {
        "text": " ".join(sentences),
        "language": language,
        "needsNativeSpeakerReview": language != "en",
    }


def build_refusal_speech_payload(
    reason_code: str,
    language: SupportedLanguage,
) -> dict[str, Any]:
    """Builds fixed English, Kannada, or Hindi refusal text advising 'ask your agriculture officer'."""
    log_function_call(
        "build_refusal_speech_payload",
        {"reasonCode": reason_code, "language": language},
    )

    en_reasons: dict[str, str] = {
        "data_unavailable": "No dose can be given. The official approved pesticide data list is not available yet. Please ask your agriculture officer.",
        "banned_ingredient": "No dose can be given. This pesticide ingredient is on the banned or restricted list. Please ask your agriculture officer.",
        "not_pesticide_label": "No dose can be given. This photo does not show a pesticide bottle label. Please ask your agriculture officer.",
        "label_unreadable": "No dose can be given. The label could not be read clearly. Please ask your agriculture officer.",
        "composition_mismatch": "No dose can be given. The printed ingredient name and strength percentage on the label could not be verified. Please ask your agriculture officer.",
        "pest_not_sure": "No dose can be given. The pest or disease is not certain. Please ask your agriculture officer.",
        "unapproved_use": "No dose can be given. This pesticide is not on the official approved list for the selected crop and pest. Please ask your agriculture officer.",
        "invalid_farm_input": "No dose can be given. The plot size or sprayer tank size is not valid. Please ask your agriculture officer.",
    }

    kn_reasons: dict[str, str] = {
        "data_unavailable": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಅಧಿಕೃತ ಅನುಮೋದಿತ ಮಾಹಿತಿ ಪಟ್ಟಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "banned_ingredient": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಕೀಟನಾಶಕದ ಘಟಕಾಂಶವು ನಿಷೇಧಿತ ಅಥವಾ ನಿರ್ಬಂಧಿತ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "not_pesticide_label": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಫೋಟೋ ಕೀಟನಾಶಕದ ಲೇಬಲ್ ಆಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "label_unreadable": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಲೇಬಲ್ ಸ್ಪಷ್ಟವಾಗಿ ಓದಲಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "composition_mismatch": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಲೇಬಲ್ ಮೇಲಿನ ಘಟಕಾಂಶ ಮತ್ತು ಶೇಕಡಾವಾರು ಪ್ರಮಾಣ ಸ್ಪಷ್ಟವಾಗಿ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "pest_not_sure": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಕೀಟ ಅಥವಾ ರೋಗದ ಹೆಸರು ಖಚಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "unapproved_use": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಈ ಬೆಳೆ ಮತ್ತು ಕೀಟಕ್ಕೆ ಈ ಕೀಟನಾಶಕವು ಅಧಿಕೃತ ಅನುಮೋದಿತ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
        "invalid_farm_input": "ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ಜಮೀನಿನ ವಿಸ್ತೀರ್ಣ ಅಥವಾ ಟ್ಯಾಂಕ್ ಅಳತೆ ಸರಿಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.",
    }

    hi_reasons: dict[str, str] = {
        "data_unavailable": "कोई मात्रा नहीं बताई जा सकती। आधिकारिक स्वीकृत डेटा सूची अभी उपलब्ध नहीं है। कृपया अपने कृषि अधिकारी से पूछें।",
        "banned_ingredient": "कोई मात्रा नहीं बताई जा सकती। इस कीटनाशक का घटक प्रतिबंधित या नियंत्रित सूची में है। कृपया अपने कृषि अधिकारी से पूछें।",
        "not_pesticide_label": "कोई मात्रा नहीं बताई जा सकती। यह फोटो कीटनाशक के लेबल की नहीं है। कृपया अपने कृषि अधिकारी से पूछें।",
        "label_unreadable": "कोई मात्रा नहीं बताई जा सकती। लेबल साफ तौर पर पढ़ा नहीं जा सका। कृपया अपने कृषि अधिकारी से पूछें।",
        "composition_mismatch": "कोई मात्रा नहीं बताई जा सकती। लेबल पर छपी संरचना और प्रतिशत मात्रा स्पष्ट रूप से मेल नहीं खा रही है। कृपया अपने कृषि अधिकारी से पूछें।",
        "pest_not_sure": "कोई मात्रा नहीं बताई जा सकती। कीट या रोग की पहचान निश्चित नहीं है। कृपया अपने कृषि अधिकारी से पूछें।",
        "unapproved_use": "कोई मात्रा नहीं बताई जा सकती। इस फसल और कीट के लिए यह कीटनाशक आधिकारिक स्वीकृत सूची में नहीं है। कृपया अपने कृषि अधिकारी से पूछें।",
        "invalid_farm_input": "कोई मात्रा नहीं बताई जा सकती। खेत का आकार या टैंक का माप सही नहीं है। कृपया अपने कृषि अधिकारी से पूछें।",
    }

    if language == "en":
        text = en_reasons[reason_code]
    elif language == "kn":
        text = kn_reasons[reason_code]
    else:
        text = hi_reasons[reason_code]

    return {
        "text": text,
        "language": language,
        "needsNativeSpeakerReview": language != "en",
    }
