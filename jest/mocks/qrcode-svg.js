const React = require("react");
const { Text } = require("react-native");

// QR de verdade é SVG nativo; nos testes interessa o valor carregado.
function MockQrCode({ value }) {
  return React.createElement(Text, { testID: "catalog-qr" }, value);
}

module.exports = MockQrCode;
module.exports.default = MockQrCode;
