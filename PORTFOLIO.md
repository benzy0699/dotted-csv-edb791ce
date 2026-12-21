# Accuracy-first JSON-to-CSV conversion

This is a separate, AI-assisted correction to the original timed Make.fun contest implementation. The original submission is unchanged; this is not a new contest entry, a commissioned client order, or evidence of paid work.

## Corrected behavior

- Large integer identifiers and decimal values survive conversion without binary floating-point rounding.
- Literal dotted field names do not collide with nested paths. A literal dot is escaped as `\\.`, and a literal backslash is doubled.
- Duplicate JSON keys, nonstandard numeric constants, malformed data, and incorrect input shapes are rejected instead of silently repaired.
- Arrays remain compact JSON with exact numeric values. CSV escaping preserves commas, quotes, Unicode and embedded newlines.
- Output is written only after successful conversion; existing output files are not overwritten.

## Run locally

Python 3.10+; no third-party packages. With a JSON array of objects in `source.json`:

```sh
python converter.py source.json output.csv
python -m unittest -v test_converter.py
```

The included tests use synthetic data only: 20 regression and behavior tests passed with Python 3.12 in the verification environment. The original sample passes, as do regressions for numeric precision and dotted-key collisions.

## Limitations and client agreement

- Numeric values are exact, but original lexical exponent/zero formatting is not guaranteed. Preserve identifier-like values as strings in the source. CSV has no types; import identifier columns as text in spreadsheet software to avoid reintroducing rounding or removing leading zeros.
- Missing, null and empty string all become blank cells. Empty objects nested in rows are represented as `{}`; an all-empty array of objects is rejected because it has no columns. Confirm these rules with the buyer before processing their data.
- Default behavior preserves string data. For spreadsheet use, the optional `--spreadsheet-safe` switch prefixes potentially formula-like strings and column headings with an apostrophe; this modifies those text fields and is not a guarantee for every spreadsheet import mode. Confirm required handling with the buyer.
- Whole-file parsing is intended for modest-sized files and is not benchmarked for large datasets. The safe no-overwrite publish step uses hard links; the destination filesystem must support them. No XLSX support, deduplication or private-client processing is claimed.
- No client data, credentials or payment details are included. Discuss consent for disclosed AI assistance and any private data restrictions before accepting work.
