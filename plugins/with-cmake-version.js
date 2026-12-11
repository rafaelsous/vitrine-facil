const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * O AGP usa o CMake 3.22.1 por padrão mesmo com versão nova instalada
 * no SDK, e essa versão falha no Windows com caminhos > 260 caracteres
 * (erro do Ninja em objetos do codegen). Força o CMake 3.31.6, que
 * precisa estar instalado no Android SDK.
 */
function withCMakeVersion(config) {
  return withAppBuildGradle(config, (config) => {
    const contents = config.modResults.contents;
    if (!contents.includes('version "3.31.6"')) {
      config.modResults.contents = `${contents}

// Força CMake recente (ver plugins/with-cmake-version.js)
android {
    externalNativeBuild {
        cmake {
            version "3.31.6"
        }
    }
}
`;
    }
    return config;
  });
}

module.exports = withCMakeVersion;
