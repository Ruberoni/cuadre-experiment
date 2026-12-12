import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = path.resolve(__dirname, "..");

const COLOR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\s*\(/g;

const TAILWIND_PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke|outline|divide)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?(?:\/\d{1,3})?\b/g;

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe("Design System token discipline (ADR-012)", () => {
  it("contains no hardcoded color literals or Tailwind default palette classes outside tokens.css", () => {
    const files = collectFiles(SRC_DIR).filter((filePath) => {
      const normalized = filePath.replaceAll("\\", "/");
      if (normalized.endsWith("/styles/tokens.css")) return false;
      if (normalized.endsWith(".test.ts") || normalized.endsWith(".test.tsx")) return false;
      return true;
    });

    const violations: string[] = [];

    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8");
      const rel = path.relative(SRC_DIR, filePath).replaceAll("\\", "/");

      for (const match of content.matchAll(COLOR_LITERAL_RE)) {
        violations.push(`${rel}: color literal "${match[0]}"`);
      }
      for (const match of content.matchAll(TAILWIND_PALETTE_RE)) {
        violations.push(`${rel}: Tailwind default palette class "${match[0]}"`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains no raw Intl or toFixed/toLocaleString formatting outside src/lib/format", () => {
    const RAW_FORMAT_RE =
      /\bIntl\.(?:NumberFormat|DateTimeFormat)\b|\.(?:toFixed|toLocaleString|toLocaleDateString|toLocaleTimeString)\s*\(/g;

    const files = collectFiles(SRC_DIR).filter((filePath) => {
      const normalized = filePath.replaceAll("\\", "/");
      if (normalized.includes("/lib/format/")) return false;
      if (normalized.endsWith(".test.ts") || normalized.endsWith(".test.tsx")) return false;
      return /\.(ts|tsx)$/.test(normalized);
    });

    const violations: string[] = [];

    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8");
      const rel = path.relative(SRC_DIR, filePath).replaceAll("\\", "/");
      for (const match of content.matchAll(RAW_FORMAT_RE)) {
        violations.push(`${rel}: raw formatting "${match[0]}"`);
      }
    }

    expect(violations).toEqual([]);
  });
});
