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

type Listener = (toasts: ToastItem[]) => void;
const listeners = new Set<Listener>();
let nextId = 1;

/**
 * Pilha central única de toasts. Antes cada ToastViewport (raiz,
 * detalhe, modal) guardava a própria cópia: fechar o aviso numa
 * janela fazia a cópia da janela de trás reaparecer depois (ex.:
 * aviso do compartilhamento voltando ao abrir Editar produto).
 * Agora o toast existe uma vez só: fechar/expirar remove para
 * todas as janelas, e só o viewport da janela do topo exibe.
 */
const MAX_VISIBLE = 3;
let activeToasts: ToastItem[] = [];
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit() {
  listeners.forEach((listener) => listener(activeToasts));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(activeToasts);
  return () => listeners.delete(listener);
}

export function dismissToast(id: number) {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  if (!activeToasts.some((toast) => toast.id === id)) return;
  activeToasts = activeToasts.filter((toast) => toast.id !== id);
  emit();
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
  // Expiração central: o tempo corre uma vez só, mesmo que o toast
  // mude de janela (modal abre/fecha por cima dele).
  const timer = setTimeout(() => dismissToast(toast.id), toast.duration);
  // Não segurar o processo (testes/Node) só pelo timer do toast.
  (timer as { unref?: () => void }).unref?.();
  timers.set(toast.id, timer);
  const overflow = activeToasts.slice(0, Math.max(0, activeToasts.length - (MAX_VISIBLE - 1)));
  overflow.forEach((old) => {
    const timer = timers.get(old.id);
    if (timer) clearTimeout(timer);
    timers.delete(old.id);
  });
  activeToasts = [...activeToasts.slice(-(MAX_VISIBLE - 1)), toast];
  emit();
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

/**
 * Mensagem amigável de um erro desconhecido, com texto reserva.
 * Falha de rede vira o motivo real em português junto do texto
 * reserva — nunca o erro cru em inglês ("Network request failed")
 * nem o genérico sem causa.
 */
export function errorMessage(error: unknown, fallback: string): string {
  const message =
    error instanceof Error ? error.message : ((error as { message?: string })?.message ?? "");
  if (!message) return fallback;
  const lower = message.toLowerCase();
  if (lower.includes("precisa de conexão")) return message;
  if (
    lower.includes("network") ||
    lower.includes("fetch") ||
    lower.includes("offline") ||
    lower.includes("timeout") ||
    lower.includes("abort") ||
    lower.includes("demorou demais") ||
    lower.includes("unable to resolve host") ||
    lower.includes("no internet") ||
    lower.includes("err_internet_disconnected") ||
    lower.includes("enotfound")
  ) {
    return `${fallback.replace(/\.$/, "")}: sem conexão com a internet. Conecte-se e tente novamente.`;
  }
  return error instanceof Error ? message : fallback;
}
