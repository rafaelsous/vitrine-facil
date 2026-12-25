/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // Metade dos núcleos: no CI (4 vCPU) são 2 workers sem contenção;
  // em máquina local com mais núcleos, 2 fixos estrangulavam a
  // suíte fria para ~3 min (2026-12-25). 15s dá folga sem esconder
  // travamento (30s fez a suíte levar ~5 min esperando timeouts).
  maxWorkers: "50%",
  testTimeout: 15000,
  // forceExit: nenhum handle aberto (--detectOpenHandles limpo em
  // 2026-12-25), mas no Windows o processo ficava minutos vivo
  // depois de 366/366 — haste map/antivírus segurando a saída.
  // Encerra ao fim dos testes; falha continua falhando.
  forceExit: true,
  // roots restritos: sem isso o haste map varre o projeto inteiro
  // a cada execução — inclusive android/ gerado pelo prebuild na
  // máquina de quem builda local — e o processo fica "correndo"
  // muito depois de os testes passarem (2026-12-25, Windows).
  roots: ["<rootDir>/src", "<rootDir>/jest"],
  modulePathIgnorePatterns: ["<rootDir>/android", "<rootDir>/ios", "<rootDir>/coverage"],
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
