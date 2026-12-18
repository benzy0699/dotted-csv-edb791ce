import { readFileSync, readdirSync, openSync, writeFileSync, closeSync } from "node:fs";

type Field = {
  path: string;
  children: Record<string, Field>;
  index?: number;
};
function field(path: string): Field {
  return { path, children: Object.create(null) };
}
function csv(s: string) {
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

function convert(input: string, output: string) {
  const rows = JSON.parse(readFileSync(input, "utf8"));
  const root = field("");
  const columns = new Map<string, Field>();
  const refs: Field[] = [];
  const values: string[] = [];
  const ends = new Uint32Array(rows.length);

  // Intern each path segment once. Distinct paths can share a dotted name.
  function visit(obj: Record<string, unknown>, parent: Field) {
    for (const key in obj) {
      const v = obj[key];
      const node = parent.children[key] ??= field(parent === root ? key : parent.path + "." + key);
      if (v !== null && typeof v === "object" && !Array.isArray(v)) {
        visit(v as Record<string, unknown>, node);
        continue;
      }
      if (node.index === undefined) {
        node.index = -1;
        columns.set(node.path, node);
      }
      if (v === null || v === "") continue;
      refs.push(node);
      values.push(typeof v === "string" ? csv(v) : Array.isArray(v) ? csv(JSON.stringify(v)) : String(v));
    }
  }
  for (let i = 0; i < rows.length; i++) {
    visit(rows[i], root);
    ends[i] = refs.length;
  }
  const names = [...columns.keys()].sort();
  const width = names.length;
  names.forEach((name, i) => columns.get(name)!.index = i);
  const fd = openSync(output, "w");
  const cells = new Array<string>(width);
  const commas = ",".repeat(Math.max(0, width - 1));
  let chunk = names.map(csv).join(",") + "\n";
  let start = 0;
  const used: number[] = [];
  const ascending = (a: number, b: number) => a - b;
  for (const end of ends) {
    const sparse = width > 64 && (end - start) * 16 < width;
    for (let j = start; j < end; j++) {
      const col = refs[j];
      const k = col.index === -1 ? (col.index = columns.get(col.path)!.index!) : col.index!;
      cells[k] = values[j];
      if (sparse) used.push(k);
    }
    if (sparse) {
      let prev = 0;
      for (const k of used.sort(ascending)) {
        chunk += commas.slice(0, k - prev) + cells[k];
        cells[k] = "";
        prev = k;
      }
      chunk += commas.slice(prev) + "\n";
      used.length = 0;
    } else {
      chunk += cells.join(",") + "\n";
      cells.fill("");
    }
    start = end;
    if (chunk.length >= 262144) {
      writeFileSync(fd, chunk);
      chunk = "";
    }
  }
  writeFileSync(fd, chunk);
  closeSync(fd);
}

const src = process.env.MAKEFUN_INPUT_DIR ?? process.argv[2] ?? "/input";
const dst = process.env.MAKEFUN_OUTPUT_DIR ?? process.argv[3] ?? "/output";
for (const file of readdirSync(src)) {
  if (file.endsWith(".in")) convert(src + "/" + file, dst + "/" + file.slice(0,-3) + ".out");
}
