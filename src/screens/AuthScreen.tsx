import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Moon, Sun, TriangleAlert } from "lucide-react-native";

import { Button, Card, Field, Screen, Title } from "../components/UI";
import { StoreLogoPicker } from "../components/StoreLogoPicker";
import { isSupabaseConfigured } from "../lib/supabase";

import { useApp } from "../store/AppStore";
import { notifyError, notifyInfo, notifySuccess } from "../lib/toast";
import { isValidEmail } from "../lib/email";
import { getThemeColors } from "../theme";

type Errors = Partial<Record<"name" | "email" | "password" | "storeName", string>>;

export function AuthScreen() {
  const { registerUser, login, resetPassword, isDark, toggleTheme } = useApp();
  const colors = getThemeColors(isDark);
  const [mode, setMode] = useState<"register" | "login">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [storeName, setStoreName] = useState("");
  const [logoUri, setLogoUri] = useState<string>();
  const [errors, setErrors] = useState<Errors>({});

  const validate = () => {
    const nextErrors: Errors = {};
    if (mode === "register" && !name.trim()) nextErrors.name = "Informe seu nome.";
    if (!isValidEmail(email)) nextErrors.email = "Informe um e-mail válido, como voce@exemplo.com.";
    if (password.length < 6) nextErrors.password = "A senha precisa ter pelo menos 6 caracteres.";
    if (mode === "register" && !storeName.trim())
      nextErrors.storeName = "Informe o nome da sua loja.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    try {
      const result =
        mode === "register"
          ? await registerUser(name, email, password, storeName, logoUri)
          : await login(email, password);
      if (result.ok && result.message) notifyInfo(result.message);
      if (!result.ok)
        notifyError(
          result.message ??
            (mode === "register"
              ? "Não foi possível criar a conta."
              : "Não foi possível entrar. Confira os dados informados."),
        );
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : "Verifique sua conexão com a internet e tente novamente.",
      );
    }
  };

  const forgotPassword = async () => {
    if (!isValidEmail(email)) {
      setErrors((current) => ({
        ...current,
        email: "Informe seu e-mail para receber o link de recuperação.",
      }));
      return;
    }
    const result = await resetPassword(email);
    if (result.ok) notifySuccess(result.message ?? "Verifique seu e-mail.");
    else notifyError(result.message ?? "Não foi possível enviar. Tente novamente.");
  };

  const switchMode = () => {
    setErrors({});
    setMode(mode === "register" ? "login" : "register");
  };

  return (
    <Screen scroll refreshable={false}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Title subtitle="Gestão simples para o seu negócio">Vitrine Fácil</Title>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isDark ? "Usar tema claro" : "Usar tema escuro"}
          accessibilityState={{ selected: isDark }}
          onPress={toggleTheme}
          className="mt-4 min-h-[48px] min-w-[48px] items-center justify-center rounded-2xl border"
          android_ripple={{ color: colors.selectedSurface }}
          style={{ backgroundColor: colors.surface, borderColor: colors.border }}
        >
          {isDark ? (
            <Sun color={colors.warning} size={22} />
          ) : (
            <Moon color={colors.primaryText} size={22} />
          )}
        </Pressable>
      </View>

      {!isSupabaseConfigured && (
        <Card className="mb-5">
          <View className="flex-row items-start gap-3">
            <TriangleAlert color={colors.warning} size={24} />
            <Text className="flex-1 text-base leading-6" style={{ color: colors.text }}>
              O aplicativo ainda não foi conectado ao servidor. Confira a configuração antes de
              tentar entrar.
            </Text>
          </View>
        </Card>
      )}

      <Card>
        <Text
          accessibilityRole="header"
          className="mb-4 text-xl font-bold"
          style={{ color: colors.text }}
        >
          {mode === "register" ? "Crie seu acesso" : "Entrar"}
        </Text>
        {mode === "register" && (
          <Field
            label="Seu nome"
            value={name}
            onChangeText={(value) => {
              setName(value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
            placeholder="Ex.: Maria Souza"
            required
            error={errors.name}
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="next"
          />
        )}
        <Field
          label="E-mail"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setErrors((current) => ({ ...current, email: undefined }));
          }}
          keyboardType="email-address"
          placeholder="voce@exemplo.com"
          required
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          returnKeyType="next"
        />
        <Field
          label="Senha"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setErrors((current) => ({ ...current, password: undefined }));
          }}
          placeholder="Mínimo de 6 caracteres"
          secureTextEntry
          required
          error={errors.password}
          helperText={mode === "register" ? "Use pelo menos 6 caracteres." : undefined}
          autoCapitalize="none"
          autoComplete="password"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
        {mode === "register" && (
          <>
            <Field
              label="Nome da loja"
              value={storeName}
              onChangeText={(value) => {
                setStoreName(value);
                setErrors((current) => ({ ...current, storeName: undefined }));
              }}
              placeholder="Ex.: Vitrine da Maria"
              required
              error={errors.storeName}
              autoCapitalize="words"
            />
            <StoreLogoPicker uri={logoUri} onChange={setLogoUri} optional />
          </>
        )}
        <Button label={mode === "register" ? "Criar usuário e loja" : "Entrar"} onPress={submit} />
        {mode === "login" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Esqueci minha senha"
            onPress={() => void forgotPassword()}
            className="mt-2 min-h-[48px] items-center justify-center px-2"
          >
            <Text
              className="text-center text-base font-semibold"
              style={{ color: colors.primaryText }}
            >
              Esqueci minha senha
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === "register" ? "Já tenho um usuário" : "Criar novo usuário"}
          onPress={switchMode}
          className="mt-2 min-h-[48px] w-full items-center justify-center px-2"
        >
          <Text
            className="text-center text-base font-semibold leading-6"
            style={{ color: colors.primaryText }}
          >
            {mode === "register" ? "Já tenho um usuário" : "Criar novo usuário"}
          </Text>
        </Pressable>
      </Card>
    </Screen>
  );
}
