/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  testMatch: ["**/__tests__/**/*.test.ts?(x)"],
  moduleNameMapper: {
    "^react-native-safe-area-context$": "<rootDir>/jest/mocks/safe-area-context.js",
    "^@react-native-community/datetimepicker$": "<rootDir>/jest/mocks/datetimepicker.js",
    "store/AppStore$": "<rootDir>/jest/mocks/app-store.js",
    "^lucide-react-native$": "<rootDir>/jest/mocks/lucide.js",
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
