const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("@expo/config-plugins");

/**
 * O fundo da janela (activityBackground) vem do backgroundColor do
 * app.json, que é uma cor só — a do tema claro. No tema escuro, o
 * intervalo entre a splash sumir e o primeiro frame do app piscava
 * claro antes do loading escuro. Este plugin grava a variante
 * noturna da cor (values-night), igual ao fundo escuro do tema e da
 * splash escura, para a transição ser contínua nos dois temas.
 */
function withNightWindowBackground(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const nightDir = path.join(
        config.modRequest.projectRoot,
        "android/app/src/main/res/values-night",
      );
      fs.mkdirSync(nightDir, { recursive: true });
      const colorsPath = path.join(nightDir, "colors.xml");
      let contents = fs.existsSync(colorsPath)
        ? fs.readFileSync(colorsPath, "utf8")
        : '<resources xmlns:tools="http://schemas.android.com/tools"></resources>';
      if (!contents.includes('name="activityBackground"')) {
        contents = contents.replace(
          "</resources>",
          '  <color name="activityBackground">#020617</color>\n</resources>',
        );
        fs.writeFileSync(colorsPath, contents);
      }
      return config;
    },
  ]);
}

module.exports = withNightWindowBackground;
