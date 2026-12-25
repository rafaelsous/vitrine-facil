import { ActivityIndicator, Modal, Text, View } from "react-native";

import { getThemeColors } from "../theme";

export function ProcessingOverlay({
  visible,
  message,
  isDark,
}: Readonly<{
  visible: boolean;
  message: string;
  isDark: boolean;
}>) {
  const colors = getThemeColors(isDark);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View className="flex-1 items-center justify-center bg-black/45 px-8">
        <View
          accessibilityViewIsModal
          accessibilityLiveRegion="polite"
          className="min-w-[220px] items-center rounded-3xl px-7 py-6"
          style={{ backgroundColor: colors.surface }}
        >
          <ActivityIndicator color={colors.primaryText} size="large" />
          <Text className="mt-4 text-center text-base font-semibold" style={{ color: colors.text }}>
            {message}
          </Text>
          <Text className="mt-1 text-center text-sm" style={{ color: colors.muted }}>
            Aguarde um momento
          </Text>
        </View>
      </View>
    </Modal>
  );
}
