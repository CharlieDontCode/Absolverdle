"""Extract the string table from Absolver's UE4 v1 (Compact) .locres files.

Only the string table is needed for word-list research; it contains every
localized value in file order. Usage:
    python tools/extract_locres.py <input.locres> <output.txt>
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path


def read_compact_string(buf: bytes, pos: int) -> tuple[str, int]:
    (length,) = struct.unpack_from("<i", buf, pos)
    pos += 4
    if length == 0:
        return "", pos
    if length < 0:
        n = -length
        text = buf[pos : pos + n * 2].decode("utf-16le", errors="replace")
        pos += n * 2
    else:
        text = buf[pos : pos + length].decode("utf-8", errors="replace")
        pos += length
    return text.rstrip("\x00"), pos


def extract(path: Path) -> list[str]:
    buf = path.read_bytes()
    if buf[16] != 1:
        raise ValueError(f"Unsupported LocRes version {buf[16]} (expected 1/Compact)")
    (table_offset,) = struct.unpack_from("<Q", buf, 17)
    (count,) = struct.unpack_from("<i", buf, table_offset)
    pos = table_offset + 4
    strings: list[str] = []
    for _ in range(count):
        text, pos = read_compact_string(buf, pos)
        strings.append(text)
    return strings


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    strings = extract(Path(sys.argv[1]))
    out = Path(sys.argv[2])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(s.replace("\r", " ").replace("\n", " ") for s in strings) + "\n", encoding="utf-8")
    print(f"Extracted {len(strings)} strings -> {out}")


if __name__ == "__main__":
    main()
