const React = require("react");
const { View } = require("react-native");

// Câmera simulada: permissão concedida e nenhuma leitura automática.
function CameraView(props) {
  return React.createElement(View, props);
}

module.exports = {
  CameraView,
  useCameraPermissions: () => [
    { granted: true, canAskAgain: true, status: "granted" },
    async () => ({ granted: true }),
    async () => ({ granted: true }),
  ],
};
