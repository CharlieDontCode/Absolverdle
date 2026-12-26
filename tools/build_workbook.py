"""Build the review workbook: wordlists/Absolverdle_Word_List.xlsx

Usage:
    python tools/build_workbook.py [--out PATH]

The workbook is the approval surface for the Absolverdle word list. It is generated
from tools/wordlist_data.py and research/locres_capitalized_5_6.json; after editing
it, run tools/export_wordlists.py to produce wordlists/wordlists.json for the Activity.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.drawing.image import Image as XLImage
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

import wordlist_data as wd

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "wordlists" / "Absolverdle_Word_List.xlsx"
CAPITALIZED_JSON = ROOT / "research" / "locres_capitalized_5_6.json"
ICON_PNG = ROOT / "assets" / "icon.png"

# Palette shared with the BOLV icon (tools/make_icon.py)
BG = "1B2A22"        # dark tile background
GREEN = "6AAA64"     # tile green
YELLOW = "C9B458"    # tile yellow
GREY = "3A3A3C"      # tile grey
LIGHT = "F4F6F2"     # light surface
PALE_GREEN = "E3F1E0"
PALE_YELLOW = "F8F0D2"
PALE_RED = "F9DEDC"
PALE_GREY = "ECECEC"
WHITE = "FFFFFF"
INK = "1F2A24"
MUTED = "5B675F"

THIN_GREY = Side(style="thin", color="D5DBD3")
BORDER = Border(left=THIN_GREY, right=THIN_GREY, top=THIN_GREY, bottom=THIN_GREY)

HEADER_FONT = Font(name="Calibri", size=11, bold=True, color=WHITE)
BODY_FONT = Font(name="Calibri", size=10.5, color=INK)
TITLE_FONT = Font(name="Calibri", size=22, bold=True, color=WHITE)
SECTION_FONT = Font(name="Calibri", size=12.5, bold=True, color=WHITE)
BOLD_FONT = Font(name="Calibri", size=10.5, bold=True, color=INK)
MUTED_FONT = Font(name="Calibri", size=10, italic=True, color=MUTED)
LINK_FONT = Font(name="Calibri", size=10.5, color="1F5FA8", underline="single")

WORD_HEADERS = [
    ("#", 5),
    ("Word", 14),
    ("Length", 8),
    ("Category", 22),
    ("Description", 50),
    ("Evidence / Source Context", 62),
    ("Sources", 14),
    ("Status", 13),
    ("Reviewer Notes", 28),
]


def fill(color: str) -> PatternFill:
    return PatternFill("solid", start_color=color, end_color=color)


def style_range(ws, ref: str, *, fill_color=None, font=None, align=None, border=None):
    for row in ws[ref]:
        for cell in row:
            if fill_color:
                cell.fill = fill(fill_color)
            if font:
                cell.font = font
            if align:
                cell.alignment = align
            if border:
                cell.border = border


def set_widths(ws, widths):
    for col, width in widths.items():
        ws.column_dimensions[col].width = width


def merge_and_write(ws, ref, value, *, fill_color=None, font=None, align=None, border=False):
    ws.merge_cells(ref)
    first = ref.split(":")[0]
    ws[first] = value
    style_range(
        ws,
        ref,
        fill_color=fill_color,
        font=font,
        align=align or Alignment(vertical="center", wrap_text=True),
        border=BORDER if border else None,
    )
    return ws[first]


# ---------------------------------------------------------------------------
# Read Me
# ---------------------------------------------------------------------------
def build_readme(wb, entries5, entries6, excluded_count):
    ws = wb.active
    ws.title = "Read Me"
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.tabColor = BG

    widths = {"A": 3, "B": 32, "C": 15, "D": 15, "E": 15, "F": 15, "G": 34, "H": 3, "I": 20, "J": 20}
    set_widths(ws, widths)

    merge_and_write(ws, "A1:G1", "Absolverdle - Word List Research & Approval Workbook", fill_color=BG, font=TITLE_FONT,
                    align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[1].height = 42

    merge_and_write(ws, "A2:G2", f"Prepared {wd.ACCESS_DATE} for review before the Discord game uses the list.",
                    fill_color=BG, font=Font(name="Calibri", size=10.5, italic=True, color="D8E4DA"),
                    align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[2].height = 22

    merge_and_write(
        ws, "A3:G3",
        "DRAFT FOR APPROVAL  |  Review the two word sheets and set Status to Approved, Proposed or Rejected. Rejected words are left out of the game.",
        fill_color=YELLOW, font=Font(name="Calibri", size=10.5, bold=True, color="2B2410"),
        align=Alignment(horizontal="left", vertical="center", indent=1, wrap_text=True),
    )
    ws.row_dimensions[3].height = 30

    # Embed the approved-direction icon in the top-right.
    if ICON_PNG.exists():
        img = XLImage(str(ICON_PNG))
        img.width = 148
        img.height = 148
        ws.add_image(img, "I1")
        ws.row_dimensions[4].height = 28

    row = 5
    merge_and_write(ws, f"A{row}:G{row}", "AT A GLANCE", fill_color=BG, font=SECTION_FONT,
                    align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[row].height = 24

    row += 1
    headers = ["Sheet / List", "Entries", "Proposed", "Approved", "Rejected", "Notes"]
    for col, h in zip(range(2, 8), headers):
        c = ws.cell(row=row, column=col, value=h)
        c.font = HEADER_FONT
        c.fill = fill(GREEN)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        c.border = BORDER
    ws.row_dimensions[row].height = 22

    c5 = Counter(e["status_default"] for e in entries5)
    c6 = Counter(e["status_default"] for e in entries6)
    glance = [
        ("5-Letter Words", len(entries5), c5.get("Proposed", 0), c5.get("Approved", 0), c5.get("Rejected", 0), "Used by the MVP free-play mode."),
        ("6-Letter Words", len(entries6), c6.get("Proposed", 0), c6.get("Approved", 0), c6.get("Rejected", 0), "Reserved for the future 6-letter mode (deferred)."),
        ("Excluded Candidates", excluded_count, "-", "-", "-", "Considered and left out, with reasons."),
    ]
    for r in glance:
        row += 1
        for col, value in enumerate(r, start=2):
            c = ws.cell(row=row, column=col, value=value)
            c.font = BODY_FONT
            c.border = BORDER
            c.alignment = Alignment(vertical="center", wrap_text=(col == 7), horizontal="center" if 3 <= col <= 6 else "left")
        ws.row_dimensions[row].height = 22
    total_row = row + 1
    totals = [
        "Total entries",
        len(entries5) + len(entries6),
        sum(1 for e in entries5 + entries6 if e["status_default"] == "Proposed"),
        sum(1 for e in entries5 + entries6 if e["status_default"] == "Approved"),
        sum(1 for e in entries5 + entries6 if e["status_default"] == "Rejected"),
        "Proposed + Approved entries are exported to the Activity word list.",
    ]
    for col, value in enumerate(totals, start=2):
        c = ws.cell(row=total_row, column=col, value=value)
        c.font = BOLD_FONT
        c.fill = fill(LIGHT)
        c.border = BORDER
        c.alignment = Alignment(vertical="center", wrap_text=(col == 7), horizontal="center" if 3 <= col <= 6 else "left")
    ws.row_dimensions[total_row].height = 22

    def section(title):
        nonlocal row
        row += 2
        merge_and_write(ws, f"A{row}:G{row}", title, fill_color=BG, font=SECTION_FONT,
                        align=Alignment(horizontal="left", vertical="center", indent=1))
        ws.row_dimensions[row].height = 24
        row += 1

    def paragraph(text, *, height=None, bold=False, fill_color=None):
        nonlocal row
        merge_and_write(ws, f"A{row}:G{row}", text, font=BOLD_FONT if bold else BODY_FONT, fill_color=fill_color,
                        align=Alignment(horizontal="left", vertical="top", wrap_text=True, indent=1))
        if height is None:
            lines = max(1, math.ceil(len(text) / 150))
            height = max(18, lines * 15 + 4)
        ws.row_dimensions[row].height = height
        row += 1

    section("WHAT IS BUILT NOW vs. WHAT IS DEFERRED")
    paragraph("MVP (built now): a free-play, 5-letter Absolverdle round inside Discord as an Activity with a visual interface (tile board, on-screen keyboard, Give up, stats and help; no slash commands). Each round draws a random answer from the 5-letter sheet, accepts six valid guesses from the same sheet, and scores them with Wordle rules (green / yellow / grey, duplicates handled). Hints unlock by guess: on guess 3 the category hint reveals the category only; on guess 6 the final hint reveals the category and the full description. Give up reveals the answer and counts as a loss.")
    paragraph("Deferred until requested (features 1-4): (1) a dedicated 6-letter mode - the 6-letter sheet below is already curated for it; (2) daily auto-update of the puzzle list; (3) archive mode for previous days; (4) the group-results embed showing who is playing and everyone's score grids. The 5-letter list is the base for the MVP and those later modes.")
    paragraph("Google Sheets copy: wordlists/google_sheets/Absolverdle_Google_Sheets.xlsx (tabs: All Words, 5 Letter Words, 6 Letter Words) plus CSV exports of the same lists. Upload the .xlsx to Google Drive and open it with Google Sheets, or import a CSV with File > Import in Google Sheets.")
    paragraph("Icon: the Discord app icon uses the BOLV 2x2 tile mark at assets/icon.png (B green, O yellow, L grey, V green; Baloo 2 ExtraBold, rounded tiles on dark green), matching the supplied Wordle-style reference. 'BOLV' is short for 'bolver', a community name for Absolver; 'bolver' is included in the 6-letter list.")

    section("HOW THE WORD LIST WAS BUILT")
    bullets = [
        "- Primary source: the game's own English localization file (ThePlaines.locres), extracted to research/locres_en_strings.txt (2,996 strings) with tools/extract_locres.py. It supplied item descriptions, move names, dialogue and world terms.",
        "- Cross-check: the 253-move game data file absolver-redux-3.1-moves.json (confirmed move names such as Wheel Kick), Fextralife wiki pages (Attacks, Bosses, NPCs, Lore, Locations, Weapons) and official Absolver / Sloclap / Steam material.",
        "- Candidate discovery: 567 capitalized 5- and 6-letter tokens from the localization strings were screened, plus specific checks for move names and wiki-only terms. Every kept word appears in Absolver material and has a description, an evidence note and source keys.",
        "- Inclusion rules: single alphabetic ASCII word; exactly 5 or 6 letters; lowercase; clearly tied to Absolver's world, people, gear, moves, systems, lore or community; meaningful as a Wordle answer with a fair hint.",
        "- Exclusions: general English / UI / dialogue words, debug placeholders, multi-word names, iconic terms of the wrong length (Absolver, Prospect, Downfall, Adal...), and ambiguous or internal-looking labels (Boken, Rifts, Taiju, Wrecks...). All are listed on the Excluded Candidates sheet.",
    ]
    for b in bullets:
        paragraph(b)

    section("APPROVAL WORKFLOW")
    steps = [
        "1. Review the 5-Letter Words and 6-Letter Words sheets (or the Google Sheets copy in wordlists/google_sheets). Each row shows the word, category, description, evidence, sources and a Status dropdown (Proposed / Approved / Rejected).",
        "2. Change Status to Approved for words you accept, or Rejected for any you want removed. Use Reviewer Notes for comments. 'Proposed' and 'Approved' both stay playable; only 'Rejected' is dropped on export.",
        "3. Save the workbook, close Excel, then run:  python tools/export_wordlists.py  (this reads your edited workbook and updates wordlists/wordlists.json).",
        "4. Restart the Activity server (python main.py) to pick up the new list. Note: build_workbook.py rebuilds this workbook from tools/wordlist_data.py and resets manual Status edits, so do not run it after editing the workbook. To change the underlying data permanently, edit wordlist_data.py, then run build_workbook.py and export_wordlists.py.",
    ]
    for s in steps:
        paragraph(s)

    section("ICONIC TERMS THAT DID NOT FIT 5 x 6")
    paragraph("Absolver (8), Prospect (8), Downfall (8), Windfall (8), Forsaken (8), Stagger (7), Essence (7), Tension (7), Adal (4), Ripa (4), Fold (4), Mask (4). Related shorter forms are in the lists where possible (for example decks, stance, style, mines, tower, folded).")

    # Category breakdown
    section("COUNTS BY CATEGORY")
    cat_header_row = row
    for col, h in enumerate(["Category", "5-letter", "6-letter", "Total"], start=2):
        c = ws.cell(row=row, column=col, value=h)
        c.font = HEADER_FONT
        c.fill = fill(GREEN)
        c.border = BORDER
        c.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[row].height = 21
    used_categories = [c for c in wd.CATEGORIES if c in {e["category"] for e in entries5 + entries6}]
    count5 = Counter(e["category"] for e in entries5)
    count6 = Counter(e["category"] for e in entries6)
    for cat in used_categories:
        row += 1
        vals = [cat, count5.get(cat, 0), count6.get(cat, 0), count5.get(cat, 0) + count6.get(cat, 0)]
        for col, v in enumerate(vals, start=2):
            c = ws.cell(row=row, column=col, value=v)
            c.font = BODY_FONT
            c.border = BORDER
            c.alignment = Alignment(horizontal="left" if col == 2 else "center", vertical="center")
            if row % 2 == 0:
                c.fill = fill(LIGHT)
    row += 1
    totals_cat = ["All categories", sum(count5.values()), sum(count6.values()), sum(count5.values()) + sum(count6.values())]
    for col, v in enumerate(totals_cat, start=2):
        c = ws.cell(row=row, column=col, value=v)
        c.font = BOLD_FONT
        c.fill = fill(PALE_GREEN if col != 5 else PALE_YELLOW)
        c.border = BORDER
        c.alignment = Alignment(horizontal="left" if col == 2 else "center", vertical="center")

    # Checklist
    section("REVIEWER CHECKLIST")
    for item in [
        "[  ]  5-letter list reviewed and approved for the MVP",
        "[  ]  6-letter list reviewed and approved for the future 6-letter mode",
        "[  ]  Descriptions and evidence spot-checked for accuracy / tone",
        "[  ]  Workbook saved and wordlists/wordlists.json exported",
    ]:
        paragraph(item, fill_color=PALE_YELLOW, height=21)

    paragraph(f"Generated {datetime.now().strftime('%Y-%m-%d %H:%M')} by tools/build_workbook.py. Web sources accessed {wd.ACCESS_DATE}.", height=18)
    ws.cell(row=row - 1, column=2).font = MUTED_FONT

    ws.print_options.horizontalCentered = True
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1


# ---------------------------------------------------------------------------
# Word sheets
# ---------------------------------------------------------------------------
def build_word_sheet(wb, title, tab_color, entries):
    ws = wb.create_sheet(title)
    ws.sheet_properties.tabColor = tab_color
    ws.sheet_view.showGridLines = False

    for idx, (header, width) in enumerate(WORD_HEADERS, start=1):
        col = get_column_letter(idx)
        ws.column_dimensions[col].width = width
        c = ws.cell(row=1, column=idx, value=header)
        c.font = HEADER_FONT
        c.fill = fill(BG)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        c.border = BORDER
    ws.row_dimensions[1].height = 26

    for i, e in enumerate(entries, start=1):
        r = i + 1
        sources = ", ".join(e["sources"])
        values = [i, e["word"], e["length"], e["category"], e["description"], e["evidence"], sources, e["status_default"], e.get("reviewer_notes", "")]
        for idx, v in enumerate(values, start=1):
            c = ws.cell(row=r, column=idx, value=v)
            c.font = BODY_FONT
            c.border = BORDER
            c.alignment = Alignment(
                horizontal="center" if idx in (1, 3, 7, 8) else "left",
                vertical="top" if idx in (5, 6, 9) else "center",
                wrap_text=idx in (4, 5, 6, 9),
            )
            if i % 2 == 0 and idx != 8:
                c.fill = fill("FAFBF9")
        # Word column styled like a tile letter.
        wc = ws.cell(row=r, column=2)
        wc.font = Font(name="Calibri", size=11.5, bold=True, color=INK)
        wc.alignment = Alignment(horizontal="left", vertical="center")
        ws.row_dimensions[r].height = row_height(e, WORD_HEADERS, (5, 6, 4, 9))

    last_row = len(entries) + 1
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:I{last_row}"

    # Status formatting + dropdown, extended to row 600 so new rows can be added.
    fmt_rules = [
        ("Approved", PALE_GREEN),
        ("Rejected", PALE_RED),
        ("Proposed", PALE_YELLOW),
    ]
    for value, color in fmt_rules:
        ws.conditional_formatting.add(
            f"H2:H600",
            FormulaRule(formula=[f'$H2="{value}"'], fill=fill(color), font=Font(bold=True, color=INK)),
        )
    dv = DataValidation(type="list", formula1='"Proposed,Approved,Rejected"', allow_blank=True, showDropDown=False)
    dv.error = "Choose Proposed, Approved or Rejected."
    dv.errorTitle = "Invalid status"
    dv.prompt = "Proposed / Approved = playable. Rejected = removed on export."
    dv.promptTitle = "Word status"
    ws.add_data_validation(dv)
    dv.add(f"H2:H600")

    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.print_title_rows = "1:1"
    return ws


def row_height(entry, headers, wrap_cols_idx):
    widths = {idx: w for idx, (_, w) in enumerate(headers, start=1)}
    lines = 1
    values = [entry["description"], entry["evidence"], entry["category"], entry.get("reviewer_notes", "")]
    for idx, text in zip(wrap_cols_idx, values):
        if not text:
            continue
        per_line = max(8, int(widths[idx] * 1.12))
        lines = max(lines, math.ceil(len(str(text)) / per_line))
    return min(96, max(30, lines * 14.5 + 8))


# ---------------------------------------------------------------------------
# Excluded sheet
# ---------------------------------------------------------------------------
def build_excluded_sheet(wb, excluded_rows):
    ws = wb.create_sheet("Excluded Candidates")
    ws.sheet_properties.tabColor = GREY
    ws.sheet_view.showGridLines = False
    headers = [("#", 5), ("Term", 20), ("Length", 8), ("Reason Category", 34), ("Notes / Context", 100)]
    for idx, (header, width) in enumerate(headers, start=1):
        col = get_column_letter(idx)
        ws.column_dimensions[col].width = width
        c = ws.cell(row=1, column=idx, value=header)
        c.font = HEADER_FONT
        c.fill = fill(BG)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        c.border = BORDER
    ws.row_dimensions[1].height = 26

    for i, row_data in enumerate(excluded_rows, start=1):
        r = i + 1
        vals = [i, row_data["term"], row_data["length"], row_data["reason"], row_data["notes"]]
        for idx, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=idx, value=v)
            c.font = BODY_FONT
            c.border = BORDER
            c.alignment = Alignment(horizontal="center" if idx in (1, 3) else "left", vertical="top" if idx == 5 else "center",
                                    wrap_text=idx in (2, 4, 5))
            if i % 2 == 0:
                c.fill = fill("FAFBF9")
        lines = max(1, math.ceil(len(row_data["notes"]) / 108), math.ceil(len(row_data["reason"]) / 34))
        ws.row_dimensions[r].height = min(60, max(20, lines * 14 + 6))

    ws.freeze_panes = "B2"
    ws.auto_filter.ref = f"A1:E{len(excluded_rows) + 1}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    return ws


# ---------------------------------------------------------------------------
# Sources & Method sheet
# ---------------------------------------------------------------------------
def build_sources_sheet(wb):
    ws = wb.create_sheet("Sources & Method")
    ws.sheet_properties.tabColor = BG
    ws.sheet_view.showGridLines = False
    set_widths(ws, {"A": 3, "B": 13, "C": 17, "D": 42, "E": 48, "F": 58})
    merge_and_write(ws, "A1:F1", "Sources & Method", fill_color=BG, font=TITLE_FONT,
                    align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[1].height = 38
    merge_and_write(ws, "A2:F2", f"All web sources accessed {wd.ACCESS_DATE}. Source keys below match the Sources column on the word sheets.",
                    font=MUTED_FONT, align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[2].height = 20

    row = 4
    merge_and_write(ws, f"A{row}:F{row}", "SOURCE KEY", fill_color=BG, font=SECTION_FONT,
                    align=Alignment(horizontal="left", vertical="center", indent=1))
    ws.row_dimensions[row].height = 24
    row += 1
    for col, h in enumerate(["Key", "Type", "Title / Citation", "URL / Location", "What it contributed"], start=2):
        c = ws.cell(row=row, column=col, value=h)
        c.font = HEADER_FONT
        c.fill = fill(GREEN)
        c.border = BORDER
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 22

    # Table lives in columns B..F; column A is a narrow margin for the section bars.
    for key, src in wd.SOURCES.items():
        row += 1
        vals = [key, src["type"], src["title"], src["url"], src["notes"]]
        for offset, v in enumerate(vals):
            col = offset + 2  # B..F
            c = ws.cell(row=row, column=col, value=v)
            c.font = BOLD_FONT if col == 2 else BODY_FONT
            c.border = BORDER
            c.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
            if col in (4, 5) and isinstance(v, str) and v.startswith("http"):
                c.hyperlink = v
                c.font = LINK_FONT
        lines = max(math.ceil(len(src["notes"]) / 62), math.ceil(len(src["title"]) / 42), math.ceil(len(src["url"]) / 50))
        ws.row_dimensions[row].height = max(22, lines * 14 + 6)

    def section(title):
        nonlocal row
        row += 2
        merge_and_write(ws, f"A{row}:F{row}", title, fill_color=BG, font=SECTION_FONT,
                        align=Alignment(horizontal="left", vertical="center", indent=1))
        ws.row_dimensions[row].height = 24
        row += 1

    def para(text, bold=False):
        nonlocal row
        merge_and_write(ws, f"A{row}:F{row}", text, font=BOLD_FONT if bold else BODY_FONT,
                        align=Alignment(horizontal="left", vertical="top", wrap_text=True, indent=1))
        ws.row_dimensions[row].height = max(18, math.ceil(len(text) / 165) * 15 + 4)
        row += 1

    section("METHOD")
    para("1. Extract localization. tools/extract_locres.py parsed the UE4 LocRes v1 table in ThePlaines.locres (EN) into research/locres_en_strings.txt: 2,996 localized values covering gear descriptions, move names, prompts, dialogue and UI text.")
    para("2. Discover candidates. research/locres_capitalized_5_6.json lists 567 tokens of 5 or 6 letters that appear capitalized at least once (295 five-letter, 272 six-letter). Lowercase-only tokens were also scanned (research/uncapped_5_6_tokens.txt) and cross-checked against an English word list. Move names were verified against absolver-redux-3.1-moves.json.")
    para("3. Cross-check against community and official sources. Fextralife pages confirmed bosses, NPCs, lore regions, locations, weapons and mechanics. The official site, Steam page and Sloclap page confirmed core vocabulary (Combat Decks, stances, Schools, Downfall, Faejin, arenas, and the Absolver/Prospect/Adal Empire setting).")
    para("4. Curate. Each candidate was kept only if it is a real, Absolver-specific 5- or 6-letter word with a fair description. Generic UI/grammar words were excluded; ambiguous or internal-only labels (Boken, Rifts, Taiju, Wrecks, Basin) were excluded to avoid unfair answers. The Excluded Candidates sheet records the decision for every leftover capitalized token and for manual exclusions.")
    para("5. Add community vocabulary. 'bolver' (6 letters) was added from the project owner's note that BOLV / bolver is a community name for Absolver; it is the only non-game-file entry and is marked with the COMMUNITY source.")

    section("LIMITATIONS & NOTES")
    para("- Absolver Wiki (wiki.gg) returned HTTP 401 and Fandom returned HTTP 403 to automated fetches, so Fextralife, official pages, and the game's localization and move data carried the research. Some item descriptions exist only in localization strings; evidence quotes are from those strings unless another source key is listed.")
    para("- The localization file stores values without keys/namespaces; ordering and context were used to attribute move names and gear descriptions. Words whose meaning could not be established were excluded rather than guessed.")
    para("- Locations: research/locres_en_strings.txt and research/locres_capitalized_5_6.json are extracted research artifacts; C:\\Users\\user\\absolver-redux-damage-curve\\absolver-redux-3.1-moves.json is an existing local modding data file referenced read-only.")
    para("- Icon font: Baloo 2 (SIL Open Font License) in assets/fonts/Baloo2.ttf; icon source is tools/make_icon.py.")
    para("- Descriptions are written to be fair hints for Absolverdle players: they never contain the answer word itself. They are used at the final hint (guess 6) and in the result card; the category hint (guess 3) reveals only the category. Evidence notes quote or closely paraphrase the source.")

    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    return ws


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    problems = wd.validate()
    if problems:
        for p in problems:
            print("ERROR:", p, file=sys.stderr)
        raise SystemExit(1)

    entries5 = [dict(e, length=5, status_default="Proposed") for e in wd.WORDS_5]
    entries6 = [dict(e, length=6, status_default="Proposed") for e in wd.WORDS_6]
    entries5.sort(key=lambda e: e["word"])
    entries6.sort(key=lambda e: e["word"])

    capitalized = json.loads(CAPITALIZED_JSON.read_text(encoding="utf-8"))
    excluded_rows = wd.build_excluded(capitalized)

    wb = Workbook()
    wb.properties.title = "Absolverdle Word List - Research & Approval Workbook"
    wb.properties.subject = "Curated Absolver 5-letter and 6-letter words for Absolverdle"
    wb.properties.creator = "Absolverdle project"
    wb.properties.description = f"Generated {wd.ACCESS_DATE} from tools/wordlist_data.py"

    build_readme(wb, entries5, entries6, len(excluded_rows))
    build_word_sheet(wb, "5-Letter Words", GREEN, entries5)
    build_word_sheet(wb, "6-Letter Words", YELLOW, entries6)
    build_excluded_sheet(wb, excluded_rows)
    build_sources_sheet(wb)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(args.out)
    print(f"Wrote {args.out}")
    print(f"  5-letter: {len(entries5)} entries")
    print(f"  6-letter: {len(entries6)} entries")
    print(f"  excluded candidates: {len(excluded_rows)}")


if __name__ == "__main__":
    main()
