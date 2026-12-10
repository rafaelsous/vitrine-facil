import sonarjs from "eslint-plugin-sonarjs";
import tsParser from "@typescript-eslint/parser";
export default [
  sonarjs.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true }, sourceType: "module" },
    },
  },
  { ignores: ["node_modules/**", ".expo/**", "dist/**", "drizzle/**"] },
];
