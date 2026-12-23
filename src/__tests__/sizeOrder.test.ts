import { compareSizeLabels, sortVariantsBySize } from "../lib/sizeOrder";

const labels = (variants: { label: string }[]) => variants.map((variant) => variant.label);
const of = (...names: string[]) => names.map((label) => ({ label }));

describe("ordem natural de tamanhos", () => {
  it("numéricos crescentes, como no exemplo do Rafael", () => {
    expect(labels(sortVariantsBySize(of("37", "35", "39", "36", "38")))).toEqual([
      "35",
      "36",
      "37",
      "38",
      "39",
    ]);
  });

  it("meio número entra entre os inteiros", () => {
    expect(labels(sortVariantsBySize(of("36", "35,5", "35", "35.5")))).toEqual([
      "35",
      "35,5",
      "35.5",
      "36",
    ]);
  });

  it("letras na ordem conhecida, como no exemplo do Rafael", () => {
    expect(labels(sortVariantsBySize(of("GG", "P", "XG", "PP", "M", "G")))).toEqual([
      "PP",
      "P",
      "M",
      "G",
      "GG",
      "XG",
    ]);
  });

  it("aceita minúsculas, acento e palavras de tamanho", () => {
    expect(labels(sortVariantsBySize(of("Grande", "pequena", "Média", "gg", "p")))).toEqual([
      "p",
      "pequena",
      "Média",
      "Grande",
      "gg",
    ]);
  });

  it("Único e desconhecidos depois, em ordem alfabética estável", () => {
    expect(labels(sortVariantsBySize(of("Verde", "Único", "Azul", "M")))).toEqual([
      "M",
      "Único",
      "Azul",
      "Verde",
    ]);
  });

  it("não altera a lista original e mantém equivalentes na ordem", () => {
    const original = of("G", "M", "M");
    const sorted = sortVariantsBySize(original);
    expect(labels(original)).toEqual(["G", "M", "M"]);
    expect(labels(sorted)).toEqual(["M", "M", "G"]);
  });

  it("comparador é consistente nos dois sentidos", () => {
    expect(compareSizeLabels("35", "36")).toBeLessThan(0);
    expect(compareSizeLabels("GG", "G")).toBeGreaterThan(0);
    expect(compareSizeLabels("M", "M")).toBe(0);
  });

  it("página pública do catálogo ordena igual", () => {
    // A página pública espelha a mesma regra em JS puro (docs/loja.js).
    const loja = jest.requireActual("../../docs/loja.js") as {
      sortVariants: (variants: { label: string }[]) => { label: string }[];
    };
    expect(labels(loja.sortVariants(of("37", "35", "36")))).toEqual(["35", "36", "37"]);
    expect(labels(loja.sortVariants(of("GG", "P", "XG", "PP", "M", "G")))).toEqual([
      "PP",
      "P",
      "M",
      "G",
      "GG",
      "XG",
    ]);
    expect(labels(loja.sortVariants(of("Azul", "Único", "M")))).toEqual(["M", "Único", "Azul"]);
  });
});
