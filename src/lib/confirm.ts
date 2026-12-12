/**
 * Popup de confirmação próprio do app (ver
 * src/components/ConfirmDialog.tsx), no lugar do Alert nativo do
 * Android, cujo layout não acompanha o tema do Vitrine Fácil.
 *
 * Uso: const confirmado = await confirmAction({ title, message });
 */
export type ConfirmRequest = {
  id: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
  resolve: (confirmed: boolean) => void;
};

type Listener = (request: ConfirmRequest) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function subscribeConfirmRequests(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function confirmAction(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const request: ConfirmRequest = {
      id: nextId++,
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel ?? "Confirmar",
      cancelLabel: options.cancelLabel ?? "Cancelar",
      destructive: options.destructive ?? false,
      resolve,
    };
    if (listeners.size === 0) {
      // Sem o popup montado, não travar o fluxo: trata como cancelado.
      resolve(false);
      return;
    }
    listeners.forEach((listener) => listener(request));
  });
}
