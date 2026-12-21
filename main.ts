import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// JSON.parse normally rounds large integers before the converter sees them.
// Keep each original numeric token, including decimals and exponent notation.
class ExactNumber {
  readonly lexeme: string;
  constructor(lexeme: string) { this.lexeme = lexeme; }
}
type JSONValue = null | boolean | string | ExactNumber | JSONValue[] | { [key: string]: JSONValue };
type RecordValue = { [key: string]: JSONValue };

function parseLossless(source: string): JSONValue {
  return JSON.parse(source, (_key, value, context?: { source?: string }) => {
    if (typeof value === "number") {
      if (typeof context?.source !== "string") {
        throw new Error("This converter requires JSON.parse reviver source support (Node.js 22+).");
      }
      return new ExactNumber(context.source);
    }
    return value;
  });
}

function isRecord(value: JSONValue): value is RecordValue {
  return value !== null && typeof value === "object" && !(value instanceof ExactNumber) && !Array.isArray(value);
}

// Escape literal dots and backslashes BEFORE joining path segments. Distinct
// JSON paths are now distinct CSV column names, even across different rows.
function escapeSegment(segment: string): string {
  return segment.replaceAll("\\", "\\\\").replaceAll(".", "\\.");
}

function csv(value: string): string {
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

function jsonText(value: JSONValue): string {
  if (value instanceof ExactNumber) return value.lexeme;
  if (Array.isArray(value)) return "[" + value.map(jsonText).join(",") + "]";
  if (isRecord(value)) {
    return "{" + Object.entries(value).map(([k, v]) => JSON.stringify(k) + ":" + jsonText(v)).join(",") + "}";
  }
  return JSON.stringify(value);
}

function flatten(row: RecordValue): Map<string, string> {
  const fields = new Map<string, string>();
  function visit(value: JSONValue, path: string[]) {
    if (isRecord(value) && Object.keys(value).length > 0) {
      for (const [key, child] of Object.entries(value)) {
        if (key === "") throw new Error("Empty JSON keys are out of scope.");
        visit(child, [...path, escapeSegment(key)]);
      }
      return;
    }
    const column = path.join(".");
    if (fields.has(column)) throw new Error("Duplicate flattened column: " + column);
    fields.set(column, value === null ? "" : typeof value === "string" ? value : jsonText(value));
  }
  for (const [key, value] of Object.entries(row)) {
    if (key === "") throw new Error("Empty JSON keys are out of scope.");
    visit(value, [escapeSegment(key)]);
  }
  return fields;
}

export function convertText(source: string): string {
  const parsed = parseLossless(source);
  if (!Array.isArray(parsed) || parsed.some(row => !isRecord(row))) {
    throw new Error("Expected a JSON array of objects.");
  }
  const rows = parsed.map(row => flatten(row as RecordValue));
  const columns = [...new Set(rows.flatMap(row => [...row.keys()]))].sort();
  if (!columns.length) return ""; // empty datasets or objects with no fields
  return [columns.map(csv).join(","), ...rows.map(row => columns.map(name => csv(row.get(name) ?? "")).join(","))].join("\n") + "\n";
}

export function convert(input: string, output: string): void {
  writeFileSync(output, convertText(readFileSync(input, "utf8")), "utf8");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const src = process.argv[2], dst = process.argv[3];
  if (!src || !dst) throw new Error("Usage: node main.ts <input-folder> <output-folder>");
  mkdirSync(dst, { recursive: true });
  for (const file of readdirSync(src)) {
    if (file.endsWith(".in")) convert(join(src, file), join(dst, file.slice(0, -3) + ".out"));
  }
}
