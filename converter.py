"""Accuracy-first conversion of JSON arrays of objects into CSV."""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import tempfile
from decimal import Decimal
from pathlib import Path
from typing import Any


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"Duplicate JSON key: {key!r}")
        obj[key] = value
    return obj


def _reject_constant(value: str) -> None:
    raise ValueError(f"Non-JSON numeric constant: {value}")


def _column(path: tuple[str, ...]) -> str:
    # Escape the escape character before escaping literal dots.
    return ".".join(key.replace("\\", "\\\\").replace(".", "\\.") for key in path)


def _flatten(obj: dict[str, Any], prefix: tuple[str, ...] = ()) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in obj.items():
        path = (*prefix, key)
        if isinstance(value, dict) and value:
            result.update(_flatten(value, path))
        else:
            result[_column(path)] = value
    return result


def _json_compact(value: Any) -> str:
    """Serialize parsed JSON values without converting Decimal to binary float."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, (int, Decimal)):
        return str(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(_json_compact(item) for item in value) + "]"
    if isinstance(value, dict):
        return "{" + ",".join(
            json.dumps(key, ensure_ascii=False) + ":" + _json_compact(item)
            for key, item in value.items()
        ) + "}"
    raise TypeError(f"Unsupported JSON value: {type(value).__name__}")


def _safe_text(value: str, spreadsheet_safe: bool) -> str:
    # Opt-in text neutralization. A CSV reader can still see the added apostrophe.
    if spreadsheet_safe and (
        value.startswith(("\t", "\r", "\n"))
        or value.lstrip().startswith(("=", "+", "-", "@"))
    ):
        return "'" + value
    return value


def _cell(value: Any, spreadsheet_safe: bool) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return _safe_text(value, spreadsheet_safe)
    return _json_compact(value)


def convert(text: str, *, spreadsheet_safe: bool = False) -> str:
    """Return CSV text. Missing/null/empty strings are represented as blank cells."""
    rows = json.loads(
        text,
        parse_int=int,
        parse_float=Decimal,
        parse_constant=_reject_constant,
        object_pairs_hook=_unique_object,
    )
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ValueError("Expected a JSON array containing only objects")
    flat = [_flatten(row) for row in rows]
    columns = sorted({key for row in flat for key in row})
    if not columns and not rows:
        return ""
    if not columns:
        raise ValueError("No columns to represent; all rows are empty objects")
    rendered = [_safe_text(key, spreadsheet_safe) for key in columns]
    if len(set(rendered)) != len(rendered):
        raise ValueError("Spreadsheet-safe header transformation would create duplicate columns")
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(rendered)
    for row in flat:
        writer.writerow([_cell(row.get(key), spreadsheet_safe) for key in columns])
    return output.getvalue()


def convert_file(source: Path, destination: Path, *, spreadsheet_safe: bool = False) -> None:
    """Write to a new destination only after successful parsing and conversion."""
    if source.resolve() == destination.resolve():
        raise ValueError("Input and output must be different files")
    if destination.exists():
        raise FileExistsError(f"Refusing to overwrite {destination}")
    result = convert(source.read_text(encoding="utf-8-sig"), spreadsheet_safe=spreadsheet_safe)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="", dir=destination.parent, delete=False
        ) as handle:
            tmp = Path(handle.name)
            handle.write(result)
        # Publish an already-written file without replacing an existing destination.
        os.link(tmp, destination)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--spreadsheet-safe", action="store_true",
                        help="Prefix potentially formula-like strings and headers with an apostrophe")
    args = parser.parse_args()
    try:
        convert_file(args.source, args.destination, spreadsheet_safe=args.spreadsheet_safe)
    except (OSError, ValueError, RecursionError) as exc:
        parser.exit(2, f"Error: {exc}\n")


if __name__ == "__main__":
    main()
