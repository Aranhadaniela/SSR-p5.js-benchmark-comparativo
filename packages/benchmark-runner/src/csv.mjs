import { createWriteStream, existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export const CSV_COLUMNS = [
  "timestamp",
  "framework",
  "network_profile",
  "cpu_throttling_rate",
  "canvas_count",
  "sample_type",
  "sample_index",
  "fcp_ms",
  "lcp_ms",
  "tbt_ms",
  "js_bytes",
  "longtask_count",
  "navigation_ms",
  "error",
];

function csvEscape(value) {
  const str = String(value);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export async function createCsvWriter(outPath) {
  await mkdir(path.dirname(outPath), { recursive: true });
  const isNew = !existsSync(outPath);
  const stream = createWriteStream(outPath, { flags: "a" });
  if (isNew) stream.write(CSV_COLUMNS.join(",") + "\n");

  return {
    writeRow(row) {
      stream.write(CSV_COLUMNS.map((col) => csvEscape(row[col] ?? "")).join(",") + "\n");
    },
    close() {
      return new Promise((resolve) => stream.end(resolve));
    },
  };
}
