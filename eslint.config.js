const expo = require("eslint-config-expo/flat");

module.exports = [
  ...expo,
  { ignores: ["drizzle/**", "dist/**", "node_modules/**", ".expo/**", ".env"] },
];
