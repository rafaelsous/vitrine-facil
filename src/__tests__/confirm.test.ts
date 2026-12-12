import { confirmAction, subscribeConfirmRequests } from "../lib/confirm";

describe("confirmAction", () => {
  it("resolve true quando o popup confirma", async () => {
    const unsubscribe = subscribeConfirmRequests((request) => {
      expect(request.title).toBe("Excluir produto");
      expect(request.destructive).toBe(true);
      request.resolve(true);
    });
    await expect(
      confirmAction({ title: "Excluir produto", message: "Deseja remover?", destructive: true }),
    ).resolves.toBe(true);
    unsubscribe();
  });

  it("resolve false quando o popup cancela", async () => {
    const unsubscribe = subscribeConfirmRequests((request) => request.resolve(false));
    await expect(confirmAction({ title: "Sair", message: "Tem certeza?" })).resolves.toBe(false);
    unsubscribe();
  });

  it("sem popup montado, trata como cancelado sem travar", async () => {
    await expect(confirmAction({ title: "Excluir", message: "Deseja excluir?" })).resolves.toBe(
      false,
    );
  });
});
