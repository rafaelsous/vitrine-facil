const fs = require("node:fs");
const path = require("node:path");
const { withAndroidStyles, withDangerousMod } = require("@expo/config-plugins");

/**
 * Entre a splash do Android 12+ sumir e o primeiro frame do React
 * Native, o Android mostra o fundo da janela
 * (android:windowBackground) — que era só a cor violeta, gerando uma
 * tela roxa vazia entre a splash e o carregamento, principalmente no
 * dev client enquanto o bundle carrega do Metro.
 *
 * Este plugin troca o fundo da janela por um drawable igual à splash
 * (fundo violeta + logo centralizada no tamanho em que o Android 12+
 * exibe o ícone da splash), então esse intervalo parece a splash
 * continuando, sem tela vazia. O logo é o splashscreen_logo gerado
 * pelo plugin expo-splash-screen a partir de assets/splash-icon.png.
 */
const DRAWABLE = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background" />
  <item
    android:width="160dp"
    android:height="160dp"
    android:gravity="center">
    <bitmap
      android:src="@drawable/splashscreen_logo"
      android:gravity="fill" />
  </item>
</layer-list>
`;

function withSplashWindowBackground(config) {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const drawableDir = path.join(
        config.modRequest.projectRoot,
        "android/app/src/main/res/drawable",
      );
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.writeFileSync(path.join(drawableDir, "splash_window_background.xml"), DRAWABLE);
      return config;
    },
  ]);

  config = withAndroidStyles(config, (config) => {
    const styles = config.modResults.resources.style ?? [];
    for (const style of styles) {
      if (style.$?.name !== "AppTheme") continue;
      style.item = style.item ?? [];
      const existing = style.item.find((item) => item.$?.name === "android:windowBackground");
      if (existing) {
        existing._ = "@drawable/splash_window_background";
      } else {
        style.item.push({
          $: { name: "android:windowBackground" },
          _: "@drawable/splash_window_background",
        });
      }
    }
    return config;
  });

  return config;
}

module.exports = withSplashWindowBackground;
