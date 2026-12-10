// Componentes leem o tema pelo contexto do app; nos testes, tema claro.
module.exports = {
  useApp: () => ({ isDark: false }),
};
