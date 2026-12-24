import { mergeRefreshOrigin, shouldSurfaceRefreshError } from "../lib/refreshError";

const networkError = new Error("Network request failed");
const timeoutError = new Error(
  "A conexão demorou demais e a requisição foi cancelada (timeout de rede).",
);
const validationError = { code: "42501", message: "row-level security" };

describe("refresh em segundo plano offline", () => {
  it("engole falha de rede em refresh automático (voltar ao app offline)", () => {
    expect(shouldSurfaceRefreshError("background", networkError)).toBe(false);
    expect(shouldSurfaceRefreshError("background", timeoutError)).toBe(false);
    expect(shouldSurfaceRefreshError("background", new Error("Unable to resolve host"))).toBe(
      false,
    );
  });

  it("mostra falha de rede em ação explícita (pull-to-refresh, salvar)", () => {
    expect(shouldSurfaceRefreshError("explicit", networkError)).toBe(true);
    expect(shouldSurfaceRefreshError("explicit", timeoutError)).toBe(true);
  });

  it("não esconde erro que não é de rede, nem em segundo plano", () => {
    expect(shouldSurfaceRefreshError("background", validationError)).toBe(true);
    expect(shouldSurfaceRefreshError("explicit", validationError)).toBe(true);
  });

  it("pedido explícito durante refresh automático não é engolido", () => {
    expect(mergeRefreshOrigin("background", "explicit")).toBe("explicit");
    expect(mergeRefreshOrigin("explicit", "background")).toBe("explicit");
    expect(mergeRefreshOrigin("background", "background")).toBe("background");
    expect(mergeRefreshOrigin("explicit", "explicit")).toBe("explicit");
  });
});
