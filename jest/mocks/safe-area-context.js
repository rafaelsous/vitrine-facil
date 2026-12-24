const React = require("react");
const { View } = require("react-native");

module.exports = {
  // Teste de layout pode simular a barra de status via
  // global.__mockSafeAreaInsets; padrão é inset zero.
  useSafeAreaInsets: () => global.__mockSafeAreaInsets ?? { top: 0, bottom: 0, left: 0, right: 0 },
  SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children),
};
