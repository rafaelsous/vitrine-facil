import { canAddProduct, normalizePlan, photoLimit, sharesRemaining } from "../lib/plan";
describe("plano da loja", () => {
  it("normaliza e limita fotos/produtos", () => {
    expect(normalizePlan("pro")).toBe("pro");
    expect(normalizePlan("x")).toBe("free");
    expect(photoLimit("free")).toBe(1);
    expect(photoLimit("pro")).toBe(5);
    expect(canAddProduct("free", 19)).toBe(true);
    expect(canAddProduct("free", 20)).toBe(false);
    expect(canAddProduct("pro", 999)).toBe(true);
  });
  it("contador mensal zera no mês seguinte", () => {
    const now = new Date(2026, 11, 25);
    expect(sharesRemaining("free", "2026-12", 10, now)).toBe(0);
    expect(sharesRemaining("free", "2026-11", 10, now)).toBe(10);
    expect(sharesRemaining("pro", "2026-12", 10, now)).toBe(Number.POSITIVE_INFINITY);
  });
});
