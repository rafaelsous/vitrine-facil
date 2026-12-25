declare const process: { cwd(): string };
declare function require(name: string): {
  readdirSync(dir: string): string[];
  readFileSync(path: string, encoding: string): string;
  statSync(path: string): { isDirectory(): boolean };
  join(...parts: string[]): string;
};

const { readdirSync, readFileSync, statSync } = require("node:fs");
const { join } = require("node:path");

/**
 * Folha/modal transparente tem overlay escuro: a janela precisa
 * cobrir a tela inteira, inclusive a barra de status — sem
 * `statusBarTranslucent` sobra a faixa clara no topo fora do
 * overlay (print do Rafael, 2026-12-25, modal Pro).
 */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : tsxFiles(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

describe("overlay de modal transparente", () => {
  it("todo Modal transparente cobre a barra de status e a de navegação", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles(join(process.cwd(), "src"))) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/<Modal\b[^>]*>/g)) {
        const tag = match[0];
        if (!/\btransparent\b/.test(tag)) continue;
        if (!tag.includes("statusBarTranslucent") || !tag.includes("navigationBarTranslucent")) {
          offenders.push(`${file}: ${tag.replace(/\s+/g, " ")}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
