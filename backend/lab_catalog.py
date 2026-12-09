"""The list of common blood and urine tests the lab report reader knows, and the one place their names are written.

The report is read on the person's own phone (a PDF's text layer, or a photo read on the device), so the server never sees the
file. What the phone needs from the server is only this list: the test names as Indian labs print them, the usual unit, the
other unit spellings with an exact conversion, and bounds for what a real result can be. The bounds are for catching reading
mistakes ("HbA1c 56" is a misread "5.6"); they are NOT a healthy range and are never shown as one. The range that matters is
the one printed on the person's own report, which the reader copies as printed.

Served by ``GET /labs/catalog`` (signed in, like every route). ``frontend/app/labs/catalog.fixture.json`` is a copy for the browser
tests; ``tests/test_lab_catalog.py`` holds the two together.

Each test is a dict:
    id        short stable key
    name      what Bubbles saves and shows ("Haemoglobin")
    group     the heading on the confirm screen
    unit      the usual unit, as printed by most labs
    aliases   other ways labs print the name (case, order of words, "serum", "(HGB)" and punctuation do not matter)
    bounds    [lowest, highest] value a real result can have, in the usual unit
    convert   {printed unit: [factor, offset]}; value in the usual unit = printed * factor + offset
"""
from __future__ import annotations

import re
from typing import Any, Callable

from fastapi import APIRouter, Header

VERSION = "2026-12a"

# Unit spellings that mean the same thing, key = the spelling after ``norm_unit``. The value is the unit as Bubbles writes it.
# (The same function exists in the browser: frontend/app/labs/labParse.ts normUnit. The fixture carries cases that hold them together.)
_SPELLINGS: dict[str, list[str]] = {
    "g/dL": ["g/dl", "gm/dl", "gms/dl", "gm%", "g%", "gm/100ml", "g/100ml"],
    "g/L": ["g/l", "gm/l"],
    "mg/dL": ["mg/dl", "mg%", "mg/100ml", "mgs/dl"],
    "mg/L": ["mg/l"],
    "mmol/L": ["mmol/l", "mmol/litre", "mmol/liter"],
    "mEq/L": ["meq/l", "meq/litre"],
    "µmol/L": ["umol/l", "micromol/l"],
    "µg/L": ["ug/l", "mcg/l"],
    "µg/dL": ["ug/dl", "mcg/dl", "ug%"],
    "ng/mL": ["ng/ml"],
    "ng/dL": ["ng/dl"],
    "pg/mL": ["pg/ml"],
    "pmol/L": ["pmol/l"],
    "nmol/L": ["nmol/l"],
    "µIU/mL": ["uiu/ml", "miu/l", "uiu/l", "mcu/ml", "mcuiu/ml"],
    "IU/mL": ["iu/ml"],
    "U/L": ["u/l", "iu/l", "units/l", "ui/l"],
    "mmol/mol": ["mmol/mol"],
    "%": ["percent", "per cent"],
    "fL": ["fl", "femtoliter", "femtolitre", "cu.microns", "cu.micron", "cumicron"],
    "pg": ["picogram"],
    "mm/hr": ["mm/hour", "mm/1sthr", "mm/1sthour", "mm/h", "mm/1hr", "mminfirsthour", "mm/hr."],
    "thou/µL": ["thou/ul", "thou/mm3", "thousand/ul", "103/ul", "x103/ul", "x10e3/ul", "10e3/ul", "k/ul", "103/mm3", "x103/mm3", "109/l", "x109/l", "10e9/l", "x10e9/l", "giga/l"],
    "million/µL": ["mill/mm3", "million/ul", "million/mm3", "mil/ul", "mil/mm3", "106/ul", "x106/ul", "x10e6/ul", "1012/l", "x1012/l", "x10e12/l", "m/ul", "millions/cumm", "mill/cumm"],
    "/µL": ["/ul", "/mm3", "/cumm", "cells/ul", "cells/cumm", "cells/mm3", "/cu.mm", "cells/cu.mm", "/cmm", "cells/cmm"],
    "lakhs/cumm": ["lakh/cumm", "lakhs/mm3", "lakh/mm3", "lacs/cumm", "lacs/mm3", "lac/cumm", "lakhs/cu.mm", "lakh/cu.mm"],
    "mL/min/1.73m²": ["ml/min/1.73m2", "ml/min/1.73sqm", "ml/min/1.73", "ml/min/1.73m", "ml/minute/1.73m2", "ml/min./1.73m2", "ml/min/1.73sq.m"],
    "mg/g": ["mg/gcreat", "mg/gm", "mg/gmcreat", "mg/gcr", "mg/gcreatinine"],
    "mg/mmol": ["mg/mmol"],
    "L/L": ["l/l"],
}


def norm_unit(text: str) -> str:
    """The key a printed unit is looked up by: lower case, no spaces, one micro sign, no ``^`` or ``*``, superscripts as digits."""
    t = str(text or "").lower().replace("μ", "u").replace("µ", "u").replace("³", "3").replace("²", "2").replace("¹", "1")
    t = t.replace("×", "x").replace("^", "").replace("*", "")
    return re.sub(r"\s+", "", t)


def _t(id: str, name: str, group: str, unit: str, aliases: list[str], bounds: tuple[float, float], convert: dict[str, tuple[float, float]] | None = None) -> dict[str, Any]:
    return {"id": id, "name": name, "group": group, "unit": unit, "aliases": aliases, "bounds": list(bounds),
            "convert": {u: list(pair) for u, pair in (convert or {}).items()}}


CBC, SUGAR, LIPID, THYROID, KIDNEY, LIVER, VIT, OTHER, URINE = ("Blood count", "Sugar", "Cholesterol and fats", "Thyroid", "Kidney and salts",
                                                                 "Liver", "Vitamins and iron", "Other blood tests", "Urine")
_MG_MMOL_CHOL = 38.67      # cholesterol: mmol/L x 38.67 = mg/dL
_MG_MMOL_TG = 88.57        # triglycerides: mmol/L x 88.57 = mg/dL
_MG_MMOL_GLU = 18.016      # glucose: mmol/L x 18.016 = mg/dL

TESTS: list[dict[str, Any]] = [
    # --- blood count ---
    _t("hb", "Haemoglobin", CBC, "g/dL", ["Hb", "HGB", "Hemoglobin", "Haemoglobin Hb", "Hb Haemoglobin"], (3, 25), {"g/L": (0.1, 0)}),
    _t("tlc", "Total leucocyte count", CBC, "thou/µL", ["TLC", "WBC", "WBC count", "Total WBC count", "Total leukocyte count", "White blood cell count", "Leucocyte count", "Leukocyte count", "Total white cell count"], (0.5, 300),
       {"/µL": (0.001, 0)}),
    _t("rbc", "Red blood cell count", CBC, "million/µL", ["RBC", "RBC count", "Total RBC count", "Red cell count", "Erythrocyte count", "Total red blood cell count"], (1, 9)),
    _t("hct", "Haematocrit", CBC, "%", ["PCV", "HCT", "Hematocrit", "Packed cell volume", "Haematocrit PCV", "Hematocrit PCV"], (10, 70), {"L/L": (100, 0)}),
    _t("mcv", "MCV", CBC, "fL", ["Mean corpuscular volume", "Mean cell volume"], (40, 150)),
    _t("mch", "MCH", CBC, "pg", ["Mean corpuscular haemoglobin", "Mean corpuscular hemoglobin", "Mean cell haemoglobin"], (10, 50)),
    _t("mchc", "MCHC", CBC, "g/dL", ["Mean corpuscular haemoglobin concentration", "Mean corpuscular hemoglobin concentration"], (20, 45), {"g/L": (0.1, 0)}),
    _t("rdw", "RDW", CBC, "%", ["RDW-CV", "RDW CV", "Red cell distribution width", "Red cell distribution width CV"], (8, 35)),
    _t("plt", "Platelet count", CBC, "thou/µL", ["Platelets", "PLT", "Platelet", "Total platelet count"], (5, 2000),
       {"/µL": (0.001, 0), "lakhs/cumm": (100, 0)}),
    _t("mpv", "MPV", CBC, "fL", ["Mean platelet volume"], (4, 20)),
    _t("neut", "Neutrophils", CBC, "%", ["Neutrophil", "Neutrophils percent", "Segmented neutrophils", "Polymorphs", "Neutrophils DLC"], (0, 100)),
    _t("lymph", "Lymphocytes", CBC, "%", ["Lymphocyte", "Lymphocytes percent", "Lymphocytes DLC"], (0, 100)),
    _t("eos", "Eosinophils", CBC, "%", ["Eosinophil", "Eosinophils percent", "Eosinophils DLC"], (0, 100)),
    _t("mono", "Monocytes", CBC, "%", ["Monocyte", "Monocytes percent", "Monocytes DLC"], (0, 100)),
    _t("esr", "ESR", CBC, "mm/hr", ["Erythrocyte sedimentation rate", "E.S.R.", "ESR Westergren"], (0, 150)),
    # --- sugar ---
    _t("fbs", "Fasting glucose", SUGAR, "mg/dL", ["FBS", "FBG", "FPG", "Glucose fasting", "Fasting blood sugar", "Fasting plasma glucose", "Fasting blood glucose", "Blood sugar fasting", "Sugar fasting", "Fasting sugar", "Glucose F"], (20, 900),
       {"mmol/L": (_MG_MMOL_GLU, 0)}),
    _t("ppbs", "Post-meal glucose", SUGAR, "mg/dL", ["PPBS", "PP blood sugar", "PPBG", "Glucose PP", "Glucose post prandial", "Post prandial blood sugar", "Post prandial glucose", "Postprandial glucose", "Blood sugar PP", "Blood sugar post prandial",
                                                       "2 hr post prandial glucose", "2 hour post prandial glucose", "Glucose 2 hr post meal", "Post meal glucose", "Sugar PP"], (20, 900), {"mmol/L": (_MG_MMOL_GLU, 0)}),
    _t("rbs", "Random glucose", SUGAR, "mg/dL", ["RBS", "RBG", "Random blood sugar", "Random blood glucose", "Glucose random", "Blood sugar random", "Random sugar"], (20, 900), {"mmol/L": (_MG_MMOL_GLU, 0)}),
    _t("hba1c", "HbA1c", SUGAR, "%", ["A1c", "Glycosylated haemoglobin", "Glycated haemoglobin", "Glycohaemoglobin", "Glycosylated hemoglobin", "Glycated hemoglobin", "HbA1c Glycosylated haemoglobin", "HB A1C", "Hemoglobin A1c", "Haemoglobin A1c"], (3, 20),
       {"mmol/mol": (0.09148, 2.152)}),
    _t("eag", "Estimated average glucose", SUGAR, "mg/dL", ["eAG", "Estimated average glucose eAG", "Average blood glucose", "Mean blood glucose"], (50, 600), {"mmol/L": (_MG_MMOL_GLU, 0)}),
    _t("insulin", "Fasting insulin", SUGAR, "µIU/mL", ["Insulin fasting", "Insulin", "Insulin F", "Fasting serum insulin"], (0.2, 500)),
    # --- cholesterol and fats ---
    _t("chol", "Total cholesterol", LIPID, "mg/dL", ["Cholesterol", "Cholesterol total", "Total cholesterol serum", "TC"], (50, 700), {"mmol/L": (_MG_MMOL_CHOL, 0)}),
    _t("ldl", "LDL cholesterol", LIPID, "mg/dL", ["LDL", "LDL-C", "LDL cholesterol calculated", "LDL cholesterol direct", "Low density lipoprotein", "Cholesterol LDL", "LDL chol", "Low density lipoprotein cholesterol"], (10, 500), {"mmol/L": (_MG_MMOL_CHOL, 0)}),
    _t("hdl", "HDL cholesterol", LIPID, "mg/dL", ["HDL", "HDL-C", "HDL cholesterol direct", "High density lipoprotein", "Cholesterol HDL", "HDL chol", "High density lipoprotein cholesterol"], (5, 200), {"mmol/L": (_MG_MMOL_CHOL, 0)}),
    _t("tg", "Triglycerides", LIPID, "mg/dL", ["TG", "TGL", "Triglyceride", "Triglycerides serum"], (10, 3000), {"mmol/L": (_MG_MMOL_TG, 0)}),
    _t("vldl", "VLDL cholesterol", LIPID, "mg/dL", ["VLDL", "VLDL-C", "VLDL cholesterol calculated", "Very low density lipoprotein", "Cholesterol VLDL"], (2, 500), {"mmol/L": (_MG_MMOL_CHOL, 0)}),
    _t("nonhdl", "Non-HDL cholesterol", LIPID, "mg/dL", ["Non HDL", "Non HDL cholesterol", "NonHDL cholesterol", "Cholesterol non HDL"], (20, 600), {"mmol/L": (_MG_MMOL_CHOL, 0)}),
    _t("chol_hdl", "Cholesterol to HDL ratio", LIPID, "", ["Chol HDL ratio", "Cholesterol HDL ratio", "Total cholesterol HDL ratio", "TC HDL ratio", "CHOL/HDL ratio", "Total cholesterol to HDL ratio"], (0.5, 30)),
    # --- thyroid ---
    _t("tsh", "TSH", THYROID, "µIU/mL", ["Thyroid stimulating hormone", "TSH ultrasensitive", "TSH 3rd generation", "TSH third generation", "Ultra sensitive TSH", "TSH ultra sensitive", "Thyrotropin"], (0.001, 500)),
    _t("ft4", "Free T4", THYROID, "ng/dL", ["FT4", "Free thyroxine", "Free T4 FT4", "Thyroxine free", "T4 free"], (0.05, 15), {"pmol/L": (0.07769, 0)}),
    _t("ft3", "Free T3", THYROID, "pg/mL", ["FT3", "Free triiodothyronine", "Free T3 FT3", "Triiodothyronine free", "T3 free"], (0.2, 40), {"pmol/L": (0.651, 0)}),
    _t("t3", "Total T3", THYROID, "ng/dL", ["T3", "T3 total", "Triiodothyronine", "Triiodothyronine T3", "Total triiodothyronine"], (10, 1000), {"nmol/L": (65.1, 0)}),
    _t("t4", "Total T4", THYROID, "µg/dL", ["T4", "T4 total", "Thyroxine", "Thyroxine T4", "Total thyroxine"], (0.5, 30), {"nmol/L": (0.0777, 0)}),
    _t("tpo", "Anti-TPO antibodies", THYROID, "IU/mL", ["Anti TPO", "Anti TPO antibody", "TPO antibodies", "Thyroid peroxidase antibody", "Anti thyroid peroxidase antibodies", "Anti thyroid peroxidase", "ATPO"], (0, 10000)),
    # --- kidney and salts ---
    _t("creat", "Creatinine", KIDNEY, "mg/dL", ["Creatinine serum", "S creatinine", "Serum creatinine"], (0.1, 25), {"µmol/L": (0.0113, 0)}),
    _t("urea", "Urea", KIDNEY, "mg/dL", ["Blood urea", "Urea serum", "S urea"], (3, 400), {"mmol/L": (6.006, 0)}),
    _t("bun", "Blood urea nitrogen", KIDNEY, "mg/dL", ["BUN", "Urea nitrogen", "Blood urea nitrogen BUN", "Serum urea nitrogen"], (1, 200), {"mmol/L": (2.801, 0)}),
    _t("uric", "Uric acid", KIDNEY, "mg/dL", ["Serum uric acid", "Uric acid serum", "S uric acid"], (0.5, 30), {"µmol/L": (0.0168, 0), "mmol/L": (16.81, 0)}),
    _t("egfr", "eGFR", KIDNEY, "mL/min/1.73m²", ["Estimated GFR", "Estimated glomerular filtration rate", "GFR", "eGFR CKD-EPI", "eGFR calculated"], (3, 200)),
    _t("na", "Sodium", KIDNEY, "mmol/L", ["Na", "Na+", "Serum sodium", "Sodium serum"], (100, 190), {"mEq/L": (1, 0)}),
    _t("k", "Potassium", KIDNEY, "mmol/L", ["K", "K+", "Serum potassium", "Potassium serum"], (1.5, 10), {"mEq/L": (1, 0)}),
    _t("cl", "Chloride", KIDNEY, "mmol/L", ["Cl", "Cl-", "Serum chloride", "Chloride serum"], (60, 150), {"mEq/L": (1, 0)}),
    _t("ca", "Calcium", KIDNEY, "mg/dL", ["Calcium total", "Total calcium", "Serum calcium", "Calcium serum", "Ca"], (3, 20), {"mmol/L": (4.008, 0)}),
    _t("phos", "Phosphorus", KIDNEY, "mg/dL", ["Phosphate", "Inorganic phosphorus", "Phosphorus inorganic", "Serum phosphorus", "Phosphate inorganic"], (0.5, 15), {"mmol/L": (3.097, 0)}),
    _t("mg", "Magnesium", KIDNEY, "mg/dL", ["Serum magnesium", "Magnesium serum", "Mg"], (0.4, 8), {"mmol/L": (2.431, 0)}),
    # --- liver ---
    _t("bil_t", "Total bilirubin", LIVER, "mg/dL", ["Bilirubin total", "Bilirubin", "T bilirubin", "Serum bilirubin total"], (0.05, 50), {"µmol/L": (0.0585, 0)}),
    _t("bil_d", "Direct bilirubin", LIVER, "mg/dL", ["Bilirubin direct", "Conjugated bilirubin", "D bilirubin", "Bilirubin conjugated"], (0.01, 40), {"µmol/L": (0.0585, 0)}),
    _t("ast", "SGOT (AST)", LIVER, "U/L", ["SGOT", "AST", "Aspartate aminotransferase", "Aspartate transaminase", "SGOT AST", "AST SGOT", "AST (SGOT)"], (3, 8000)),
    _t("alt", "SGPT (ALT)", LIVER, "U/L", ["SGPT", "ALT", "Alanine aminotransferase", "Alanine transaminase", "SGPT ALT", "ALT SGPT", "ALT (SGPT)"], (3, 8000)),
    _t("alp", "Alkaline phosphatase", LIVER, "U/L", ["ALP", "Alk phos", "Alkaline phosphatase ALP", "Alkaline phosphatase serum"], (10, 3000)),
    _t("ggt", "GGT", LIVER, "U/L", ["Gamma GT", "Gamma glutamyl transferase", "Gamma glutamyl transpeptidase", "GGTP", "Gamma-GT"], (2, 3000)),
    _t("tp", "Total protein", LIVER, "g/dL", ["Protein total", "Serum total protein", "Total proteins", "Proteins total"], (2, 12), {"g/L": (0.1, 0)}),
    _t("alb", "Albumin", LIVER, "g/dL", ["Serum albumin", "Albumin serum", "S albumin"], (1, 7), {"g/L": (0.1, 0)}),
    _t("glob", "Globulin", LIVER, "g/dL", ["Serum globulin", "Globulin serum", "Globulin calculated"], (0.5, 8), {"g/L": (0.1, 0)}),
    # --- vitamins and iron ---
    _t("vitd", "Vitamin D", VIT, "ng/mL", ["25 OH vitamin D", "25-hydroxy vitamin D", "25 hydroxy vitamin D", "Vitamin D 25 hydroxy", "Vitamin D total", "Vit D", "25 OH vitamin D total", "Vitamin D3", "25 hydroxy cholecalciferol",
                                          "Vitamin D 25 OH", "25(OH) vitamin D", "Vitamin D 25-hydroxy", "Total 25 OH vitamin D"], (2, 300), {"nmol/L": (0.4006, 0)}),
    _t("b12", "Vitamin B12", VIT, "pg/mL", ["B12", "Vit B12", "Cyanocobalamin", "Cobalamin", "Vitamin B 12", "Serum vitamin B12", "Vitamin B12 cyanocobalamin"], (50, 6000), {"pmol/L": (1.355, 0)}),
    _t("folate", "Folate", VIT, "ng/mL", ["Folic acid", "Serum folate", "Folate serum", "Vitamin B9"], (0.5, 60), {"nmol/L": (0.4414, 0)}),
    _t("ferritin", "Ferritin", VIT, "ng/mL", ["Serum ferritin", "Ferritin serum"], (1, 6000), {"µg/L": (1, 0)}),
    _t("iron", "Serum iron", VIT, "µg/dL", ["Iron", "Iron serum", "Iron total", "S iron"], (5, 700), {"µmol/L": (5.585, 0)}),
    _t("tibc", "TIBC", VIT, "µg/dL", ["Total iron binding capacity", "Iron binding capacity total", "Total iron-binding capacity"], (50, 900), {"µmol/L": (5.585, 0)}),
    _t("tsat", "Transferrin saturation", VIT, "%", ["Iron saturation", "Transferrin saturation percent", "Percent saturation", "Saturation transferrin"], (1, 100)),
    # --- other blood tests ---
    _t("crp", "C-reactive protein", OTHER, "mg/L", ["CRP", "C reactive protein", "CRP quantitative", "C reactive protein quantitative"], (0, 600), {"mg/dL": (10, 0)}),
    _t("hscrp", "hs-CRP", OTHER, "mg/L", ["hsCRP", "High sensitivity CRP", "High sensitivity C reactive protein", "hs C reactive protein", "CRP high sensitivity", "CRP hs"], (0, 100), {"mg/dL": (10, 0)}),
    _t("hcy", "Homocysteine", OTHER, "µmol/L", ["Homocysteine serum", "Homocysteine total", "HCY"], (1, 250)),
    # --- urine ---
    _t("u_ph", "Urine pH", URINE, "", ["pH urine", "Urine pH reaction", "Reaction pH", "pH"], (4, 10)),
    _t("u_sg", "Urine specific gravity", URINE, "", ["Specific gravity", "Specific gravity urine", "Urine SG", "Sp gravity", "Sp. gravity"], (1.0, 1.06)),
    _t("u_acr", "Urine albumin to creatinine ratio", URINE, "mg/g", ["Urine ACR", "Albumin creatinine ratio", "Microalbumin creatinine ratio", "Urine albumin creatinine ratio", "ACR urine", "Urine microalbumin creatinine ratio"], (0, 10000), {"mg/mmol": (8.84, 0)}),
]

BY_ID: dict[str, dict[str, Any]] = {t["id"]: t for t in TESTS}


def _unit_aliases() -> dict[str, str]:
    """norm_unit(printed spelling) -> the unit as Bubbles writes it, for every unit a test uses and the spellings above."""
    out: dict[str, str] = {}
    for unit, spellings in _SPELLINGS.items():
        out[norm_unit(unit)] = unit
        for s in spellings:
            out[norm_unit(s)] = unit
    for t in TESTS:
        out.setdefault(norm_unit(t["unit"]), t["unit"])
        for unit in t["convert"]:
            out.setdefault(norm_unit(unit), unit)
    out.pop("", None)
    return out


def catalog() -> dict[str, Any]:
    """The whole list, as the reader needs it."""
    return {"version": VERSION, "tests": TESTS, "unit_aliases": dict(sorted(_unit_aliases().items())),
            "unit_cases": [[raw, norm_unit(raw)] for raw in ("mg/dL", "g/dL", " Gm% ", "µIU/mL", "μIU/mL", "10^3/µL", "x10³/uL", "mL/min/1.73 m²", "cells/cumm", "")]}


def build_router(get_user: Callable[[str | None], Any]) -> APIRouter:
    router = APIRouter()

    @router.get("/labs/catalog")
    def labs_catalog(authorization: str | None = Header(default=None)) -> dict[str, Any]:
        """Public facts about tests (names, units, conversions, reading bounds). Nothing about the person; signed in like every route."""
        get_user(authorization)
        return {"status": "success", **catalog()}

    return router
