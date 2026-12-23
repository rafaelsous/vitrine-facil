/**
 * Notificações toast do app.
 *
 * Implementação própria (ver src/components/Toast.tsx): a biblioteca
 * expo-react-native-toastify dependia do react-native-modal, que usa o
 * InteractionManager removido do React Native 0.88, e os ícones dela
 * (fonte do react-native-vector-icons) não carregavam no Expo Go,
 * deixando o toast quebrado e sem ícone.
 *
 * Sucesso/erro/informação/aviso viram toast; confirmações destrutivas
 * usam o popup próprio (src/lib/confirm.ts), que exige decisão explícita.
 */
export type ToastType = "success" | "error" | "info" | "warning";
export type ToastItem = {
  id: number;
  type: ToastType;
  message: string;
  duration: number;
};

type Listener = (toast: ToastItem) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Duração legível: a base do tipo ou o tempo de ler a mensagem
 * (~55 ms por caractere), o que for maior, com teto de 10 s. Sem
 * isso, aviso longo (ex.: reserva do Expo Go ao compartilhar foto,
 * ~160 caracteres) sumia em 4,5 s, antes de dar para ler.
 */
function readableDuration(base: number, message: string): number {
  return Math.min(10_000, Math.max(base, message.length * 55));
}

function notify(type: ToastType, message: string, baseDuration: number) {
  const toast: ToastItem = {
    id: nextId++,
    type,
    message,
    duration: readableDuration(baseDuration, message),
  };
  listeners.forEach((listener) => listener(toast));
}

export function notifySuccess(message: string) {
  notify("success", message, 3500);
}

export function notifyError(message: string) {
  notify("error", message, 5500);
}

export function notifyInfo(message: string) {
  notify("info", message, 4000);
}

export function notifyWarning(message: string) {
  notify("warning", message, 4500);
}

/** Mensagem amigável de um erro desconhecido, com texto reserva. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
