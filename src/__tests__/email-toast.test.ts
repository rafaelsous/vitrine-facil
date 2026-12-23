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
    // Pilha central: cada emissão é a lista ativa (máx. 3 visíveis);
    // a última foto tem os 3 mais recentes, na ordem.
    let received: { type: string; message: string }[] = [];
    const unsubscribe = subscribeToasts((toasts) => {
      received = toasts;
    });
    notifySuccess("Produto cadastrado.");
    notifyError("Não foi possível salvar.");
    notifyInfo("Sincronizando dados.");
    notifyWarning("Confira a quantidade.");
    unsubscribe();
    notifySuccess("Não deve chegar.");
    expect(received).toHaveLength(3);
    expect(received[0]).toMatchObject({ type: "error", message: "Não foi possível salvar." });
    expect(received[1]).toMatchObject({ type: "info", message: "Sincronizando dados." });
    expect(received[2]).toMatchObject({ type: "warning", message: "Confira a quantidade." });
  });

  it("mensagem longa fica tempo proporcional para ler, com teto", () => {
    let received: { duration: number }[] = [];
    const unsubscribe = subscribeToasts((toasts) => {
      received = toasts;
    });
    notifyWarning("Curto.");
    notifyWarning(
      "No Expo Go o envio direto ao WhatsApp com foto não está disponível; o texto foi compartilhado pela folha do sistema. No APK instalado, a foto vai anexada.",
    );
    notifyError("x".repeat(400));
    unsubscribe();
    received = received.slice(-3);
    // Curta mantém a base do tipo; a longa (~160 caracteres) passa
    // bem dos 4,5 s que não davam para ler; nenhuma passa de 10 s.
    expect(received[0].duration).toBe(4500);
    expect(received[1].duration).toBeGreaterThan(8000);
    expect(received[2].duration).toBe(10_000);
  });

  it("errorMessage usa a mensagem do erro ou o texto reserva", () => {
    expect(errorMessage(new Error("Estoque insuficiente."), "reserva")).toBe(
      "Estoque insuficiente.",
    );
    expect(errorMessage("qualquer coisa", "reserva")).toBe("reserva");
    expect(errorMessage(new Error(""), "reserva")).toBe("reserva");
  });
});
