import { Text, View } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { Button } from "./Button";
import { Card } from "./Card";

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
  actionDisabled = false,
  actionDisabledReason,
}: Readonly<{
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  actionDisabledReason?: string;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Card className="items-center px-5 py-8">
      <Text
        accessibilityRole="header"
        className="text-center text-lg font-bold"
        style={{ color: colors.text }}
      >
        {title}
      </Text>
      <Text className="mt-2 text-center text-base leading-6" style={{ color: colors.muted }}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <View className="mt-5 w-full">
          <Button
            label={actionLabel}
            onPress={onAction}
            disabled={actionDisabled}
            disabledReason={actionDisabledReason}
          />
        </View>
      ) : null}
    </Card>
  );
}
