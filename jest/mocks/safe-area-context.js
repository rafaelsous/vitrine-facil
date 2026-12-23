const React = require("react");
const { View } = require("react-native");

module.exports = {
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children),
};
