// Which source lines of web/ the scenarios ran, from V8's block coverage and the build's own source maps. It says what
// a run proves nothing about: a changed file with no line here was never on the screen.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

export type ScriptCoverage = {
  file: string;
  ranges: { startOffset: number; endOffset: number; count: number }[];
};
/** For each source file: the lines that ran, and all its lines with code. */
export type LineCoverage = Record<string, { ran: number[]; code: number[] }>;

const DIGITS = new Map(
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map(
    (letter, value) => [letter, value],
  ),
);

type Segment = { offset: number; source: number; line: number };
type ScriptMap = { sources: string[]; segments: Segment[] };

function readMap(folder: string, file: string): ScriptMap | null {
  const path = join(folder, `${file}.map`);
  if (!existsSync(path)) return null;
  const map = JSON.parse(readFileSync(path, "utf8")) as {
    sources: string[];
    mappings: string;
  };
  const code = readFileSync(join(folder, file), "utf8"),
    segments: Segment[] = [];
  let lineStart = 0,
    source = 0,
    line = 0;
  for (const row of map.mappings.split(";")) {
    let column = 0;
    for (const packed of row.split(",")) {
      if (!packed) continue;
      const values: number[] = [];
      let value = 0,
        shift = 0;
      for (const letter of packed) {
        const digit = DIGITS.get(letter)!;
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          values.push(value & 1 ? -(value >> 1) : value >> 1);
          value = shift = 0;
        }
      }
      column += values[0]!;
      if (values.length < 4) continue;
      source += values[1]!;
      line += values[2]!;
      segments.push({ offset: lineStart + column, source, line });
    }
    const end = code.indexOf("\n", lineStart);
    lineStart = end < 0 ? code.length : end + 1;
  }
  const from = posix.dirname(file);
  return {
    // dist/assets/x.js.map names ../../web/…: from the root of the checkout.
    sources: map.sources.map((name) =>
      posix.normalize(posix.join("dist", from, name)),
    ),
    segments,
  };
}

/** Adds the scripts of many scenarios into one table. */
export function collectCoverage(dist: string) {
  const maps = new Map<string, ScriptMap | null>(),
    ran = new Map<string, Uint8Array>();
  return {
    add(scripts: ScriptCoverage[]) {
      for (const { file, ranges } of scripts) {
        if (!maps.has(file)) maps.set(file, readMap(dist, file));
        const map = maps.get(file);
        if (!map) continue;
        const hits = ran.get(file) ?? new Uint8Array(map.segments.length);
        ran.set(file, hits);
        // The innermost range decides; V8 gives an outer range before the ones inside it.
        const now = new Uint8Array(map.segments.length);
        for (const { startOffset, endOffset, count } of ranges) {
          let index = firstFrom(map.segments, startOffset);
          for (
            ;
            index < map.segments.length &&
            map.segments[index]!.offset < endOffset;
            index++
          )
            now[index] = count ? 1 : 0;
        }
        now.forEach((hit, index) => {
          if (hit) hits[index] = 1;
        });
      }
    },
    lines(): LineCoverage {
      const out = new Map<string, { ran: Set<number>; code: Set<number> }>();
      for (const [file, map] of maps) {
        if (!map) continue;
        const hits = ran.get(file)!;
        map.segments.forEach(({ source, line }, index) => {
          const name = map.sources[source]!;
          if (!name.startsWith("web/") && !name.startsWith("shared/")) return;
          const entry = out.get(name) ?? { ran: new Set(), code: new Set() };
          out.set(name, entry);
          entry.code.add(line + 1);
          if (hits[index]) entry.ran.add(line + 1);
        });
      }
      const sorted = (lines: Set<number>) => [...lines].sort((a, b) => a - b);
      return Object.fromEntries(
        [...out].map(([name, entry]) => [
          name,
          { ran: sorted(entry.ran), code: sorted(entry.code) },
        ]),
      );
    },
  };
}

function firstFrom(segments: Segment[], offset: number) {
  let low = 0,
    high = segments.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (segments[middle]!.offset < offset) low = middle + 1;
    else high = middle;
  }
  return low;
}
