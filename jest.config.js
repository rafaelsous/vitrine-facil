/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  testMatch: ["**/__tests__/**/*.test.ts?(x)"],
  moduleNameMapper: {
    "^react-native-safe-area-context$": "<rootDir>/jest/mocks/safe-area-context.js",
    "store/AppStore$": "<rootDir>/jest/mocks/app-store.js",
    "^lucide-react-native$": "<rootDir>/jest/mocks/lucide.js",
    "^react-native-qrcode-svg$": "<rootDir>/jest/mocks/qrcode-svg.js",
    "^expo-clipboard$": "<rootDir>/jest/mocks/expo-clipboard.js",
    "^expo-camera$": "<rootDir>/jest/mocks/expo-camera.js",
  },
  collectCoverageFrom: [
    "src/lib/**/*.ts",
    "src/components/Chip.tsx",
    "src/components/Button.tsx",
    "src/components/Toast.tsx",
    "src/components/DateField.tsx",
    "src/theme.ts",
  ],
};
