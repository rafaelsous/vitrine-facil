// AsyncStorage em memória para testes: o módulo nativo não existe
// no Jest e quebra qualquer tela que o importe (Home, 2026-12-24).
const store = new Map();

module.exports = {
  __esModule: true,
  default: {
    getItem: async (key) => store.get(key) ?? null,
    setItem: async (key, value) => {
      store.set(key, value);
    },
    removeItem: async (key) => {
      store.delete(key);
    },
    getAllKeys: async () => [...store.keys()],
    multiRemove: async (keys) => {
      keys.forEach((key) => store.delete(key));
    },
    clear: async () => store.clear(),
    __store: store,
  },
};
