import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

export function Field({
  label,
  value,
  onChangeText,
  keyboardType = "default",
  placeholder,
  secureTextEntry = false,
  error,
  helperText,
  required = false,
  autoCapitalize,
  autoCorrect,
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  editable = true,
}: Readonly<{
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: "default" | "number-pad" | "decimal-pad" | "email-address" | "phone-pad" | "url";
  placeholder?: string;
  secureTextEntry?: boolean;
  error?: string;
  helperText?: string;
  required?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoCorrect?: boolean;
  autoComplete?: "email" | "password" | "name" | "off";
  returnKeyType?: "done" | "next" | "search";
  onSubmitEditing?: () => void;
  editable?: boolean;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [passwordVisible, setPasswordVisible] = useState(false);
  let textContentType: "password" | "emailAddress" | "telephoneNumber" | undefined;
  if (secureTextEntry) textContentType = "password";
  else if (keyboardType === "email-address") textContentType = "emailAddress";
  else if (keyboardType === "phone-pad") textContentType = "telephoneNumber";

  let feedback: React.ReactNode = null;
  if (error) {
    feedback = (
      <Text
        accessibilityLiveRegion="polite"
        className="mt-2 text-sm font-semibold"
        style={{ color: colors.danger }}
      >
        {error}
      </Text>
    );
  } else if (helperText) {
    feedback = (
      <Text className="mt-2 text-sm" style={{ color: colors.muted }}>
        {helperText}
      </Text>
    );
  }

  return (
    <View className="mb-4">
      <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
        {label}
        {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
      </Text>
      <View
        className="min-h-[56px] flex-row items-center rounded-3xl border px-4"
        style={{
          backgroundColor: colors.surface,
          borderColor: error ? colors.danger : colors.inputBorder,
          borderWidth: error ? 2 : 1,
        }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry && !passwordVisible}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={label}
          accessibilityHint={error ?? helperText}
          autoCapitalize={autoCapitalize ?? (keyboardType === "default" ? undefined : "none")}
          // Correção automática só em texto livre: em e-mail, senha,
          // telefone e números ela só atrapalha o dado.
          autoCorrect={autoCorrect ?? (keyboardType === "default" && !secureTextEntry)}
          autoComplete={autoComplete}
          textContentType={textContentType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          editable={editable}
          className="min-h-[56px] flex-1 py-3 text-base"
          style={{ color: colors.text }}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? "Ocultar senha" : "Mostrar senha"}
            accessibilityState={{ selected: passwordVisible }}
            hitSlop={8}
            onPress={() => setPasswordVisible((visible) => !visible)}
            className="min-h-[44px] min-w-[44px] items-center justify-center"
          >
            {passwordVisible ? (
              <EyeOff color={colors.muted} size={22} />
            ) : (
              <Eye color={colors.muted} size={22} />
            )}
          </Pressable>
        )}
      </View>
      {feedback}
    </View>
  );
}
