import { isValidEmail } from "../lib/email";
import {
  errorMessage,
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
  subscribeToasts,
} from "../lib/toast";

describe("isValidEmail", () => {
  it("aceita e-mails válidos", () => {
    expect(isValidEmail("voce@exemplo.com")).toBe(true);
    expect(isValidEmail("  maria.souza@loja.com.br ")).toBe(true);
  });

  it("rejeita e-mails inválidos", () => {
    expect(isValidEmail("")).toBe(false);
    expect(isValidEmail("sem-arroba.com")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("a b@exemplo.com")).toBe(false);
    expect(isValidEmail("a@@exemplo.com")).toBe(false);
  });
});

describe("toast", () => {
  it("notifica assinantes com tipo e mensagem", () => {
    const received: unknown[] = [];
    const unsubscribe = subscribeToasts((toast) => received.push(toast));
    notifySuccess("Produto cadastrado.");
    notifyError("Não foi possível salvar.");
    notifyInfo("Sincronizando dados.");
    notifyWarning("Confira a quantidade.");
    unsubscribe();
    notifySuccess("Não deve chegar.");
    expect(received).toHaveLength(4);
    expect(received[0]).toMatchObject({ type: "success", message: "Produto cadastrado." });
    expect(received[1]).toMatchObject({ type: "error" });
    expect(received[2]).toMatchObject({ type: "info", message: "Sincronizando dados." });
    expect(received[3]).toMatchObject({ type: "warning" });
  });

  it("errorMessage usa a mensagem do erro ou o texto reserva", () => {
    expect(errorMessage(new Error("Estoque insuficiente."), "reserva")).toBe(
      "Estoque insuficiente.",
    );
    expect(errorMessage("qualquer coisa", "reserva")).toBe("reserva");
    expect(errorMessage(new Error(""), "reserva")).toBe("reserva");
  });
});
