# JSON → CSV conversion portfolio

Self-initiated demonstration, using synthetic data. This branch is a correctness-focused revision of the existing nested JSON-to-CSV converter. It is not client work and no payment or benchmark result is claimed.

## Run

Use Node.js with TypeScript stripping and JSON.parse reviver source support (verified on Node v24.24.0).

```sh
node --test test.mjs
node main.ts input output
```

Each `.in` file in the input directory must contain an array of JSON objects. The converter writes one UTF-8 `.out` CSV file per input. No packages or external services are required.

### Demonstration 1 — Nested API export

Input: `[{"id":1,"customer":{"name":"Ada","city":"Lagos"}},{"id":2,"customer":{"name":"Bola"},"active":false,"status":null}]`

```csv
active,customer.city,customer.name,id,status
,Lagos,Ada,1,
false,,Bola,2,
```

### Demonstration 2 — Exact large identifiers

Input: `[{"id":9007199254740992},{"id":9007199254740993},{"id":9223372036854775807}]`

```csv
id
9007199254740992
9007199254740993
9223372036854775807
```

The converter preserves the original numeric token rather than round-tripping through IEEE-754. Spreadsheet users must import such columns explicitly as text; opening the CSV directly in a spreadsheet can round long numbers despite the CSV containing the exact values.

### Demonstration 3 — Collision-safe columns

Input: `[{"user.id":"literal","user":{"id":"nested"}},{"user":{"id":"next"}},{"user.id":"direct"}]`

```csv
user.id,user\.id
nested,literal
next,
,direct
```

Literal dots and backslashes in key segments are escaped (dot becomes backslash-dot, backslash becomes two backslashes) before path segments are joined. Exact-number preservation also works inside serialized array cells. Tests cover wide sparse rows, CSV quoting, Unicode and invalid inputs.

## Scope

- A valid UTF-8 JSON array of objects with unique, nonempty keys; not JSON Lines, arbitrary malformed JSON, or repeated literal keys within the same object.
- Nested objects flatten to dotted columns. Arrays remain compact JSON in their cells; empty containers are represented as JSON. Null and missing values become blank cells (indistinguishable from empty strings).
- Data is held in memory. Very large inputs and custom schema transformations require separate evaluation. No speed or capacity guarantee is made.
- Source files are not modified. For spreadsheets, import identifier and other untrusted text columns as text rather than opening CSV files directly.
- No real client data is included.
