// Componentes leem o tema pelo contexto do app; nos testes, tema claro.
// Campos offline com padrão online/sem pendência; teste pode trocar
// via global.__mockApp para simular fila/conflito.
module.exports = {
  useApp: () => ({
    isDark: false,
    isOnline: true,
    pendingOperations: [],
    pendingCount: 0,
    conflictCount: 0,
    isSyncing: false,
    syncNow: async () => undefined,
    retryOperation: async () => undefined,
    discardOperation: async () => undefined,
    ...(global.__mockApp ?? {}),
  }),
};
