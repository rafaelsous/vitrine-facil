import { createRequestId } from "../lib/id";

describe("createRequestId", () => {
  it("gera UUID v4 no formato esperado", () => {
    const id = createRequestId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("gera ids diferentes a cada chamada (idempotência por tentativa)", () => {
    const ids = new Set(Array.from({ length: 100 }, () => createRequestId()));
    expect(ids.size).toBe(100);
  });
});
