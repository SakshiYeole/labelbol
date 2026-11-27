"""
Pure deterministic pesticide dose and sprayer-tank calculator for LabelBol.
Converts plot acres to hectares (1 ha = 2.47105 acres), computes unrounded
totals and tank plans, rounds product amounts strictly DOWN to 0.1 (never up)
and water to 1 decimal, keeps min/max water plans completely separate, handles
plots requiring less than 1 tank, exact full-tank multiples without a part tank,
dose ranges, and waterless granules.
"""

from __future__ import annotations

import math
from typing import Any

from backend.core.logger import log_function_call
from backend.models.dataset import ApprovedUseRow

ACRES_PER_HECTARE = 2.47105


def floor_product_to_tenths(value: float) -> float:
    """Rounds a product amount strictly DOWN to 0.1 (never up)."""
    if value <= 0:
        return 0.0
    return math.floor((value + 1e-12) * 10) / 10


def round_water_to_tenths(value: float) -> float:
    """Rounds a water volume in litres to 1 decimal place (half-up like JS Math.round)."""
    if value <= 0:
        return 0.0
    return math.floor(value * 10 + 0.5) / 10


def _build_single_water_plan(
    *,
    water_per_ha_litres: float,
    dose_min_per_ha: float,
    dose_max_per_ha: float,
    plot_hectares: float,
    tank_litres: float,
    is_spoken_plan: bool,
) -> dict[str, Any]:
    total_water_unrounded = water_per_ha_litres * plot_hectares
    total_water_litres = round_water_to_tenths(total_water_unrounded)

    conc_min_per_litre = dose_min_per_ha / water_per_ha_litres
    conc_max_per_litre = dose_max_per_ha / water_per_ha_litres

    # Case A: Total water needed for the plot is smaller than one full tank
    if total_water_unrounded < tank_litres - 1e-9:
        last_tank = {
            "waterLitres": total_water_litres,
            "productMin": floor_product_to_tenths(total_water_unrounded * conc_min_per_litre),
            "productMax": floor_product_to_tenths(total_water_unrounded * conc_max_per_litre),
        }
        return {
            "waterPerHaLitres": water_per_ha_litres,
            "totalWaterLitres": total_water_litres,
            "tankSizeLitres": tank_litres,
            "fullTanks": 0,
            "perFullTankMin": 0.0,
            "perFullTankMax": 0.0,
            "lastTank": last_tank if last_tank["waterLitres"] > 0 else None,
            "isSpokenPlan": is_spoken_plan,
        }

    # Case B: One or more full tanks, plus an optional part-filled last tank
    full_tanks = math.floor(total_water_unrounded / tank_litres + 1e-9)
    per_full_tank_min = floor_product_to_tenths(tank_litres * conc_min_per_litre)
    per_full_tank_max = floor_product_to_tenths(tank_litres * conc_max_per_litre)

    rem_water_unrounded = max(0.0, total_water_unrounded - full_tanks * tank_litres)
    rem_water_rounded = round_water_to_tenths(rem_water_unrounded)

    last_tank = (
        {
            "waterLitres": rem_water_rounded,
            "productMin": floor_product_to_tenths(rem_water_unrounded * conc_min_per_litre),
            "productMax": floor_product_to_tenths(rem_water_unrounded * conc_max_per_litre),
        }
        if rem_water_rounded > 0
        else None
    )

    return {
        "waterPerHaLitres": water_per_ha_litres,
        "totalWaterLitres": total_water_litres,
        "tankSizeLitres": tank_litres,
        "fullTanks": full_tanks,
        "perFullTankMin": per_full_tank_min,
        "perFullTankMax": per_full_tank_max,
        "lastTank": last_tank,
        "isSpokenPlan": is_spoken_plan,
    }


def calculate_dose(
    *,
    row: ApprovedUseRow,
    plot_acres: float,
    tank_litres: float,
) -> dict[str, Any]:
    """Calculates total formulated product and separate sprayer-tank mixing plans."""
    log_function_call(
        "calculate_dose",
        {
            "crop": row.crop,
            "pest": row.pest,
            "plotAcres": plot_acres,
            "tankLitres": tank_litres,
        },
    )

    if (
        not math.isfinite(plot_acres)
        or plot_acres <= 0
        or plot_acres > 10_000
        or not math.isfinite(tank_litres)
        or tank_litres <= 0
        or tank_litres > 5_000
    ):
        raise ValueError("Plot size and tank size must be positive numbers.")

    plot_hectares = plot_acres / ACRES_PER_HECTARE
    total_product_min = floor_product_to_tenths(row.dose_min_per_ha * plot_hectares)
    total_product_max = floor_product_to_tenths(row.dose_max_per_ha * plot_hectares)

    is_granule_without_water = row.water_min_l_per_ha == 0 and row.water_max_l_per_ha == 0
    mixing_plans: list[dict[str, Any]] = []

    if not is_granule_without_water:
        # Speak ONLY the plan with more water (water_max_l_per_ha); place it first.
        mixing_plans.append(
            _build_single_water_plan(
                water_per_ha_litres=row.water_max_l_per_ha,
                dose_min_per_ha=row.dose_min_per_ha,
                dose_max_per_ha=row.dose_max_per_ha,
                plot_hectares=plot_hectares,
                tank_litres=tank_litres,
                is_spoken_plan=True,
            )
        )

        if abs(row.water_max_l_per_ha - row.water_min_l_per_ha) > 1e-6:
            mixing_plans.append(
                _build_single_water_plan(
                    water_per_ha_litres=row.water_min_l_per_ha,
                    dose_min_per_ha=row.dose_min_per_ha,
                    dose_max_per_ha=row.dose_max_per_ha,
                    plot_hectares=plot_hectares,
                    tank_litres=tank_litres,
                    is_spoken_plan=False,
                )
            )

    return {
        "crop": row.crop,
        "pest": row.pest,
        "plotAcres": plot_acres,
        "tankLitres": tank_litres,
        "doseUnit": row.dose_unit,
        "doseMinPerHa": row.dose_min_per_ha,
        "doseMaxPerHa": row.dose_max_per_ha,
        "totalProductMin": total_product_min,
        "totalProductMax": total_product_max,
        "waitingDays": row.waiting_days,
        "isGranuleWithoutWater": is_granule_without_water,
        "mixingPlans": mixing_plans,
        "source": row.source,
    }
