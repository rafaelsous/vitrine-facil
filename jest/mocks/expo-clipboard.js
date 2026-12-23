/* global jest */
// Área de transferência nativa: nos testes, só registra a chamada.
module.exports = {
  setStringAsync: jest.fn(async () => true),
};
