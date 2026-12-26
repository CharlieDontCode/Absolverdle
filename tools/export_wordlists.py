"""Export the approved/proposed word list from the workbook for the static Activity.

Usage:
    python tools/export_wordlists.py [--xlsx PATH] [--out PATH] [--static-out PATH]

Reads the "5-Letter Words" and "6-Letter Words" sheets of the review workbook.
Rows whose Status is Proposed or Approved are included; Rejected/blank rows are
dropped. Rows are read by header name, so column order can change safely.
The "Description" column is exported as ``description`` (the older "Hint Clue"
header is still accepted as an alias).

Outputs:
    wordlists/wordlists.json   full metadata + evidence (for reference/tooling)
    static/wordlists.js        compact ES module imported by the static Activity
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT / "wordlists" / "Absolverdle_Word_List.xlsx"
DEFAULT_OUT = ROOT / "wordlists" / "wordlists.json"
DEFAULT_STATIC_OUT = ROOT / "static" / "wordlists.js"

INCLUDED_STATUSES = {"proposed", "approved"}
SHEETS = (("5", "5-Letter Words"), ("6", "6-Letter Words"))
REQUIRED_COLUMNS = ("Word", "Category", "Evidence / Source Context", "Sources", "Status")
DESCRIPTION_COLUMNS = ("Description", "Hint Clue")


def clean(value) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def read_sheet(ws, length: int):
    rows = ws.iter_rows(values_only=True)
    try:
        header = [clean(h) for h in next(rows)]
    except StopIteration:
        raise ValueError(f"{ws.title}: sheet is empty")
    missing = [c for c in REQUIRED_COLUMNS if c not in header]
    description_column = next((name for name in DESCRIPTION_COLUMNS if name in header), None)
    if description_column is None:
        missing.append("Description")
    if missing:
        raise ValueError(f"{ws.title}: missing columns {missing}")
    idx = {name: header.index(name) for name in header if name}
    entries, seen, skipped = [], set(), {"Rejected": 0, "Blank": 0, "Invalid": 0}
    for line_no, raw in enumerate(rows, start=2):
        if raw is None or all(v is None or str(v).strip() == "" for v in raw):
            continue
        raw = list(raw) + [None] * (len(header) - len(raw))
        word = clean(raw[idx["Word"]]).lower()
        status = clean(raw[idx["Status"]])
        status_norm = status.lower()
        if not word:
            skipped["Blank"] += 1
            continue
        if not status_norm:
            skipped["Blank"] += 1
            continue
        if status_norm == "rejected":
            skipped["Rejected"] += 1
            continue
        if status_norm not in INCLUDED_STATUSES:
            skipped["Invalid"] += 1
            print(f"WARNING: {ws.title} row {line_no}: unknown status {status!r}; row skipped", file=sys.stderr)
            continue
        if not re.fullmatch(r"[a-z]+", word) or len(word) != length:
            skipped["Invalid"] += 1
            print(f"WARNING: {ws.title} row {line_no}: {word!r} is not a {length}-letter alphabetic word; row skipped", file=sys.stderr)
            continue
        if word in seen:
            skipped["Invalid"] += 1
            print(f"WARNING: {ws.title} row {line_no}: duplicate word {word!r}; row skipped", file=sys.stderr)
            continue
        seen.add(word)
        sources = [s.strip() for s in re.split(r"[,;/]+", clean(raw[idx["Sources"]])) if s.strip()]
        notes_idx = idx.get("Reviewer Notes")
        reviewer_notes = clean(raw[notes_idx]) if notes_idx is not None else ""
        entries.append({
            "word": word,
            "category": clean(raw[idx["Category"]]),
            "description": clean(raw[idx[description_column]]),
            "evidence": clean(raw[idx["Evidence / Source Context"]]),
            "sources": sources,
            "status": "Approved" if status_norm == "approved" else "Proposed",
            "reviewer_notes": reviewer_notes,
        })
    entries.sort(key=lambda e: e["word"])
    return entries, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--xlsx", type=Path, default=DEFAULT_XLSX)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--static-out", type=Path, default=DEFAULT_STATIC_OUT)
    args = parser.parse_args()

    if not args.xlsx.exists():
        print(f"ERROR: workbook not found: {args.xlsx}\nRun: python tools/build_workbook.py", file=sys.stderr)
        raise SystemExit(1)

    wb = load_workbook(args.xlsx, data_only=True, read_only=True)
    words, report = {}, {}
    try:
        for length, sheet_name in SHEETS:
            if sheet_name not in wb.sheetnames:
                raise ValueError(f"workbook is missing sheet {sheet_name!r}")
            entries, skipped = read_sheet(wb[sheet_name], int(length))
            words[length] = entries
            approved = sum(1 for e in entries if e["status"] == "Approved")
            report[length] = {
                "included": len(entries),
                "approved": approved,
                "proposed": len(entries) - approved,
                **skipped,
            }
    finally:
        wb.close()

    if not words["5"]:
        print("ERROR: no playable 5-letter words were exported. Check the Status column.", file=sys.stderr)
        raise SystemExit(1)

    generated_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    payload = {
        "meta": {
            "title": "Absolverdle word lists",
            "generated_at": generated_at,
            "source_workbook": args.xlsx.name,
            "included_statuses": ["Proposed", "Approved"],
            "counts": {"5": len(words["5"]), "6": len(words["6"])},
        },
        "words": words,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {args.out}")
    for length in ("5", "6"):
        r = report[length]
        extra = ", ".join(f"{k.lower()}: {v}" for k, v in r.items() if k not in ("included", "approved", "proposed") and v)
        print(f"  {length}-letter: {r['included']} playable ({r['approved']} approved, {r['proposed']} proposed)" + (f"; skipped {extra}" if extra else ""))

    # Compact ES module for the static Activity: only Word, Category, Description.
    static_words = {
        length: [
            {"word": entry["word"], "category": entry["category"], "description": entry["description"]}
            for entry in words[length]
        ]
        for length in ("5", "6")
    }
    static_meta = {
        "title": "Absolverdle word lists",
        "generated_at": generated_at,
        "source_workbook": args.xlsx.name,
        "counts": {"5": len(words["5"]), "6": len(words["6"])},
    }
    static_text = (
        "// Generated by tools/export_wordlists.py from wordlists/Absolverdle_Word_List.xlsx.\n"
        "// Do not edit by hand: edit the workbook, save it, then run `python tools/export_wordlists.py`.\n"
        f"export const WORDLIST_META = {json.dumps(static_meta, ensure_ascii=False)};\n"
        f"export const WORDS = {json.dumps(static_words, ensure_ascii=False, separators=(',', ':'))};\n"
    )
    args.static_out.parent.mkdir(parents=True, exist_ok=True)
    args.static_out.write_text(static_text, encoding="utf-8")
    print(f"Wrote {args.static_out}")


if __name__ == "__main__":
    main()
