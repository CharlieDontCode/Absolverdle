"""Build Google Sheets-ready copies of the full Absolverdle word list.

Usage:
    python tools/build_google_sheet.py [--out-dir PATH]

Outputs (default wordlists/google_sheets/):
    Absolverdle_Google_Sheets.xlsx   tabs: All Words, 5 Letter Words, 6 Letter Words, How to Use
    Absolverdle_All_Words.csv
    Absolverdle_5_Letter_Words.csv
    Absolverdle_6_Letter_Words.csv

Every list has exactly four columns: Word, Length, Category, Description.
The master approval workbook (wordlists/Absolverdle_Word_List.xlsx) remains the
place to set Status; this script only builds a clean reading/copying surface.
"""

from __future__ import annotations

import argparse
import csv
import math
import sys
from collections import Counter
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

import wordlist_data as wd

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = ROOT / "wordlists" / "google_sheets"

HEADERS = ["Word", "Length", "Category", "Description"]
COL_WIDTHS = {"Word": 16, "Length": 9, "Category": 27, "Description": 96}

BG = "1B2A22"
GREEN = "6AAA64"
YELLOW = "C9B458"
GREY = "3A3A3C"
INK = "1F2A24"
MUTED = "5B675F"
WHITE = "FFFFFF"
BAND = "F8FAF8"
LIGHT = "EEF2ED"

CATEGORY_FILLS = {
    "Boss / Marked One": "F9DEDC",
    "NPC / Character": "FCE8D5",
    "Faction / People": "E0F2F1",
    "Location / Region": "E2ECF7",
    "Combat Move": "E3F1E0",
    "Combat Style / Mechanic": "DDEBF3",
    "Mask / Cosmetic": "F3E4F1",
    "Weapon / Gear": "F8F0D2",
    "Lore / World": "E8E4F3",
    "Creature / Flora": "E6F0D8",
    "Culture / Emote": "F1E5D8",
    "Community / Culture": "E9E9EC",
}

THIN = Side(style="thin", color="D5DBD3")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
HEADER_FONT = Font(name="Calibri", size=11, bold=True, color=WHITE)
BODY_FONT = Font(name="Calibri", size=10.5, color=INK)
WORD_FONT = Font(name="Calibri", size=11.5, bold=True, color=INK)
CATEGORY_FONT = Font(name="Calibri", size=10.5, bold=True, color=INK)
TITLE_FONT = Font(name="Calibri", size=20, bold=True, color=WHITE)
SECTION_FONT = Font(name="Calibri", size=12, bold=True, color=WHITE)
MUTED_FONT = Font(name="Calibri", size=10, italic=True, color=MUTED)


def fill(color: str) -> PatternFill:
    return PatternFill("solid", start_color=color, end_color=color)


def rows_for(entries, length: int) -> list[dict]:
    result = []
    for e in sorted(entries, key=lambda item: item["word"]):
        result.append(
            {
                "word": e["word"],
                "length": length,
                "category": e["category"],
                "description": e["description"],
            }
        )
    return result


def write_csv(path: Path, rows: list[dict]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(HEADERS)
        for row in rows:
            writer.writerow([row["word"], row["length"], row["category"], row["description"]])


def build_words_sheet(wb: Workbook, title: str, tab_color: str, rows: list[dict], *, first: bool = False):
    ws = wb.active if first else wb.create_sheet(title)
    ws.title = title
    ws.sheet_properties.tabColor = tab_color
    ws.sheet_view.showGridLines = False

    for idx, header in enumerate(HEADERS, start=1):
        col = get_column_letter(idx)
        ws.column_dimensions[col].width = COL_WIDTHS[header]
        cell = ws.cell(row=1, column=idx, value=header)
        cell.font = HEADER_FONT
        cell.fill = fill(BG)
        cell.border = BORDER
        cell.alignment = Alignment(horizontal="left" if header != "Length" else "center", vertical="center")
    ws.row_dimensions[1].height = 28

    desc_width = COL_WIDTHS["Description"]
    for i, row in enumerate(rows, start=1):
        r = i + 1
        banded = i % 2 == 0
        values = [row["word"], row["length"], row["category"], row["description"]]
        for idx, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=idx, value=value)
            cell.border = BORDER
            if idx == 1:
                cell.font = WORD_FONT
                cell.alignment = Alignment(horizontal="left", vertical="center")
                if banded:
                    cell.fill = fill(BAND)
            elif idx == 2:
                cell.font = BODY_FONT
                cell.alignment = Alignment(horizontal="center", vertical="center")
                if banded:
                    cell.fill = fill(BAND)
            elif idx == 3:
                cell.font = CATEGORY_FONT
                cell.fill = fill(CATEGORY_FILLS.get(row["category"], LIGHT))
                cell.alignment = Alignment(horizontal="left", vertical="center")
            else:
                cell.font = BODY_FONT
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
                if banded:
                    cell.fill = fill(BAND)
        lines = max(1, math.ceil(len(row["description"]) / (desc_width * 0.95)))
        ws.row_dimensions[r].height = max(23, lines * 14.5 + 6)

    last_row = len(rows) + 1
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:D{last_row}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    return ws


def build_how_to_sheet(wb: Workbook, rows5: list[dict], rows6: list[dict]) -> None:
    ws = wb.create_sheet("How to Use")
    ws.sheet_properties.tabColor = GREY
    ws.sheet_view.showGridLines = False
    widths = {"A": 3, "B": 30, "C": 16, "D": 16, "E": 16}
    for col, width in widths.items():
        ws.column_dimensions[col].width = width

    def merged(ref, value, *, bg=None, font=None, height=22, align=None):
        ws.merge_cells(ref)
        cell = ws[ref.split(":")[0]]
        cell.value = value
        cell.font = font or BODY_FONT
        cell.alignment = align or Alignment(horizontal="left", vertical="center", wrap_text=True, indent=1)
        if bg:
            for row in ws[ref]:
                for c in row:
                    c.fill = fill(bg)
        ws.row_dimensions[cell.row].height = height

    merged("A1:E1", "Absolverdle \u2014 Full Word List (Google Sheets copy)", bg=BG, font=TITLE_FONT, height=38,
           align=Alignment(horizontal="left", vertical="center", indent=1))
    merged("A2:E2", f"Prepared {wd.ACCESS_DATE}. {len(rows5) + len(rows6)} words: {len(rows5)} five-letter + {len(rows6)} six-letter.",
           font=MUTED_FONT)

    row = 4
    merged(f"A{row}:E{row}", "TABS & COLUMNS", bg=BG, font=SECTION_FONT, height=24)
    notes = [
        ("All Words", f"{len(rows5) + len(rows6)} rows, sorted by length then alphabetically."),
        ("5 Letter Words", f"{len(rows5)} rows. The live MVP game mode draws from this list."),
        ("6 Letter Words", f"{len(rows6)} rows. Includes 'bolver' (BOLV); reserved for the future 6-letter mode."),
        ("Columns", "Word | Length | Category | Description."),
        ("Description", "Full hint text revealed by the final hint on guess 6 (and shown in the result card). The guess-3 category hint reveals only the Category."),
    ]
    for label, text in notes:
        row += 1
        ws.merge_cells(f"A{row}:B{row}")
        ws.merge_cells(f"C{row}:E{row}")
        ws[f"A{row}"] = label
        ws[f"A{row}"].font = Font(name="Calibri", size=10.5, bold=True, color=INK)
        ws[f"C{row}"] = text
        ws[f"C{row}"].font = BODY_FONT
        ws[f"C{row}"].alignment = Alignment(horizontal="left", vertical="center", wrap_text=True, indent=1)
        ws.row_dimensions[row].height = 30 if len(text) > 95 else 20

    row += 2
    merged(f"A{row}:E{row}", "USE IN GOOGLE SHEETS", bg=BG, font=SECTION_FONT, height=24)
    instructions = [
        "Option 1: Upload Absolverdle_Google_Sheets.xlsx to Google Drive, then open it with Google Sheets. All four tabs, colors and frozen headers are kept.",
        "Option 2: In a blank Google Sheet choose File > Import > Upload, then pick Absolverdle_All_Words.csv, Absolverdle_5_Letter_Words.csv or Absolverdle_6_Letter_Words.csv.",
        "Approval statuses and evidence live in the master workbook: wordlists/Absolverdle_Word_List.xlsx. This file is the clean reading and review copy.",
    ]
    for text in instructions:
        row += 1
        merged(f"A{row}:E{row}", "\u2022  " + text, height=max(20, math.ceil(len(text) / 115) * 15 + 5))

    row += 2
    merged(f"A{row}:E{row}", "WORD COUNT BY CATEGORY", bg=BG, font=SECTION_FONT, height=24)
    row += 1
    for col, header in zip(range(2, 6), ["Category", "5-letter", "6-letter", "Total"]):
        cell = ws.cell(row=row, column=col, value=header)
        cell.font = HEADER_FONT
        cell.fill = fill(GREEN)
        cell.border = BORDER
        cell.alignment = Alignment(horizontal="left" if col == 2 else "center", vertical="center")
    count5 = Counter(r["category"] for r in rows5)
    count6 = Counter(r["category"] for r in rows6)
    used = [c for c in wd.CATEGORIES if count5.get(c, 0) + count6.get(c, 0) > 0]
    for category in used:
        row += 1
        vals = [category, count5.get(category, 0), count6.get(category, 0), count5.get(category, 0) + count6.get(category, 0)]
        for col, value in enumerate(vals, start=2):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = CATEGORY_FONT if col == 2 else BODY_FONT
            if col == 2:
                cell.fill = fill(CATEGORY_FILLS.get(category, LIGHT))
            cell.border = BORDER
            cell.alignment = Alignment(horizontal="left" if col == 2 else "center", vertical="center")
        ws.row_dimensions[row].height = 20
    row += 1
    totals = ["All categories", len(rows5), len(rows6), len(rows5) + len(rows6)]
    for col, value in enumerate(totals, start=2):
        cell = ws.cell(row=row, column=col, value=value)
        cell.font = Font(name="Calibri", size=10.5, bold=True, color=INK)
        cell.fill = fill(LIGHT)
        cell.border = BORDER
        cell.alignment = Alignment(horizontal="left" if col == 2 else "center", vertical="center")
    ws.row_dimensions[row].height = 22


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args()

    problems = wd.validate()
    if problems:
        for problem in problems:
            print("ERROR:", problem, file=sys.stderr)
        raise SystemExit(1)

    rows5 = rows_for(wd.WORDS_5, 5)
    rows6 = rows_for(wd.WORDS_6, 6)
    all_rows = sorted(rows5 + rows6, key=lambda r: (r["length"], r["word"]))

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    write_csv(out_dir / "Absolverdle_All_Words.csv", all_rows)
    write_csv(out_dir / "Absolverdle_5_Letter_Words.csv", rows5)
    write_csv(out_dir / "Absolverdle_6_Letter_Words.csv", rows6)

    wb = Workbook()
    wb.properties.title = "Absolverdle Word List (Google Sheets copy)"
    wb.properties.subject = "Word, Length, Category and Description for every Absolverdle word"
    wb.properties.creator = "Absolverdle project"
    wb.properties.description = f"Generated {wd.ACCESS_DATE} from tools/wordlist_data.py"
    build_words_sheet(wb, "All Words", GREEN, all_rows, first=True)
    build_words_sheet(wb, "5 Letter Words", GREEN, rows5)
    build_words_sheet(wb, "6 Letter Words", YELLOW, rows6)
    build_how_to_sheet(wb, rows5, rows6)
    xlsx_path = out_dir / "Absolverdle_Google_Sheets.xlsx"
    wb.save(xlsx_path)

    print(f"Wrote {xlsx_path}")
    print(f"Wrote {out_dir / 'Absolverdle_All_Words.csv'} ({len(all_rows)} rows)")
    print(f"Wrote {out_dir / 'Absolverdle_5_Letter_Words.csv'} ({len(rows5)} rows)")
    print(f"Wrote {out_dir / 'Absolverdle_6_Letter_Words.csv'} ({len(rows6)} rows)")


if __name__ == "__main__":
    main()
