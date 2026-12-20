const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * O AGP usa o CMake 3.22.1 por padrão mesmo com versão nova instalada
 * no SDK, e essa versão falha no Windows com caminhos > 260 caracteres
 * (erro do Ninja em objetos do codegen). Força o CMake 3.31.6, que
 * precisa estar instalado no Android SDK local.
 *
 * No EAS Build (nuvem) isso NÃO se aplica: a imagem do EAS não tem o
 * CMake 3.31.6 instalado (erro CXX1300 "CMake '3.31.6' was not found
 * in SDK") e o Linux não tem o limite de caminho do Windows. Por isso
 * o plugin se desativa quando roda dentro do EAS (EAS_BUILD=true).
 */
function withCMakeVersion(config) {
  if (process.env.EAS_BUILD === "true") return config;
  return withAppBuildGradle(config, (config) => {
    const contents = config.modResults.contents;
    if (!contents.includes('version "3.31.6"')) {
      config.modResults.contents = `${contents}\n\n// Força CMake recente (ver plugins/with-cmake-version.js)\nandroid {\n    externalNativeBuild {\n        cmake {\n            version "3.31.6"\n        }\n    }\n}\n`;
    }
    return config;
  });
}

module.exports = withCMakeVersion;
