module.exports = function (api) {
  const isTest = api.env("test");
  api.cache.using(() => String(isTest));
  // Sem NativeWind nos testes: className não é asserido e o
  // css-interop pesava transform/render em máquina lenta/CI,
  // estourando hooks que passam isolados (2026-12-25).
  if (isTest) {
    return { presets: ["babel-preset-expo"] };
  }
  return {
    presets: [["babel-preset-expo", { jsxImportSource: "nativewind" }], "nativewind/babel"],
  };
};
