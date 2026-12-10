const React = require("react");
const { View } = require("react-native");

// Ícone genérico para testes: qualquer nome exportado vira um View.
function MockIcon(props) {
  return React.createElement(View, props);
}

module.exports = new Proxy(
  {},
  {
    get: () => MockIcon,
  },
);
