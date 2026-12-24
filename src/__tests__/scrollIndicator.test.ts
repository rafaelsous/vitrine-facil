declare const process: { cwd(): string };
declare function require(name: string): {
  readdirSync(dir: string): string[];
  readFileSync(path: string, encoding: string): string;
  statSync(path: string): { isDirectory(): boolean };
  join(...parts: string[]): string;
};

const { readdirSync, readFileSync, statSync } = require("node:fs");
const { join } = require("node:path");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return entry === "__tests__" ? [] : tsxFiles(path);
    }
    return path.endsWith(".tsx") ? [path] : [];
  });
}

describe("barra de rolagem vertical", () => {
  it("fica oculta em toda FlatList/ScrollView vertical", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles(join(process.cwd(), "src"))) {
      const source = readFileSync(file, "utf8");
      // Abertura da tag até a linha que fecha com ">" sozinho (ou a
      // própria linha, quando a tag abre e fecha nela).
      const tags: string[] = [];
      const opening = /<(?:FlatList|ScrollView)(?=[\s>])/g;
      let match: RegExpExecArray | null;
      while ((match = opening.exec(source)) !== null) {
        const lines = source.slice(match.index).split("\n");
        const closing = lines.findIndex(
          (line, index) => line.trim() === ">" || (index === 0 && line.trimEnd().endsWith(">")),
        );
        tags.push(lines.slice(0, closing === -1 ? undefined : closing + 1).join("\n"));
      }
      for (const tag of tags) {
        const horizontal = /\bhorizontal\b/.test(tag);
        const prop = horizontal
          ? "showsHorizontalScrollIndicator={false}"
          : "showsVerticalScrollIndicator={false}";
        if (!tag.includes(prop)) offenders.push(`${file}: ${tag.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
