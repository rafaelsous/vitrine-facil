/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // CI sob carga estoura o padrão de 5s em hooks/testes de componente
  // que passam isolados (2026-12-25: 5 timeouts, 361 testes verdes).
  // 30s absorve a lentidão do runner sem mascarar falha real: teste
  // travado de verdade continua falhando, só demora mais para cair.
  testTimeout: 30000,
  testMatch: ["**/__tests__/**/*.test.ts?(x)"],
  moduleNameMapper: {
    "^react-native-safe-area-context$": "<rootDir>/jest/mocks/safe-area-context.js",
    "store/AppStore$": "<rootDir>/jest/mocks/app-store.js",
    "^lucide-react-native$": "<rootDir>/jest/mocks/lucide.js",
    "^react-native-qrcode-svg$": "<rootDir>/jest/mocks/qrcode-svg.js",
    "^expo-clipboard$": "<rootDir>/jest/mocks/expo-clipboard.js",
    "^expo-camera$": "<rootDir>/jest/mocks/expo-camera.js",
    "^@react-native-async-storage/async-storage$": "<rootDir>/jest/mocks/async-storage.js",
  },
  collectCoverageFrom: [
    "src/lib/**/*.ts",
    "src/components/Chip.tsx",
    "src/components/Button.tsx",
    "src/components/Toast.tsx",
    "src/components/DateField.tsx",
    // Componente novo testável entra aqui na mesma entrega em que
    // nasce (com teste): fora da coleta E fora das exclusões do
    // Sonar, ele conta como 0% e derruba a cobertura (2026-12-23:
    // seis componentes somaram ~1.200 linhas a 0%). Só fica fora
    // quem está conscientemente em sonar.coverage.exclusions.
    "src/components/AppKeyboardAvoidingView.tsx",
    "src/components/BarcodeScannerModal.tsx",
    "src/components/CatalogSection.tsx",
    "src/components/CollapsibleSection.tsx",
    "src/components/ListScreen.tsx",
    "src/components/ToggleRow.tsx",
    "src/components/SyncStatus.tsx",
    "src/components/CachedImage.tsx",
    "src/components/TourOverlay.tsx",
    "src/components/ProGate.tsx",
    "src/theme.ts",
  ],
};
