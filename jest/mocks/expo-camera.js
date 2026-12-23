/* global jest */
const React = require("react");
const { View } = require("react-native");

// Câmera simulada: permissão concedida e nenhuma leitura automática.
// O teste do leitor ajusta a permissão com __setCameraPermission
// (concedida, negada ou null = ainda preparando) e dispara leituras
// chamando props.onBarcodeScanned da CameraView (testID
// "barcode-camera"); __resetCameraPermission volta ao padrão.
let permission = { granted: true, canAskAgain: true, status: "granted" };
const requestPermission = jest.fn(async () => ({ granted: true }));

function CameraView(props) {
  return React.createElement(View, { testID: "barcode-camera", ...props });
}

module.exports = {
  CameraView,
  useCameraPermissions: () => [permission, requestPermission, requestPermission],
  __setCameraPermission: (next) => {
    permission = next;
  },
  __resetCameraPermission: () => {
    permission = { granted: true, canAskAgain: true, status: "granted" };
    requestPermission.mockClear();
  },
  __requestPermission: requestPermission,
};
