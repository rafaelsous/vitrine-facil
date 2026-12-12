import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Check, Moon, Sun } from "lucide-react-native";

import { ActionLink, Button, Card, EmptyState, Field, Screen, Title } from "../components/UI";
import { StoreLogoPicker } from "../components/StoreLogoPicker";

import { useApp } from "../store/AppStore";
import { errorMessage, notifyError, notifySuccess } from "../lib/toast";
import { confirmAction } from "../lib/confirm";
import { getThemeColors } from "../theme";

export function AccountScreen() {
  const {
    currentUser,
    currentStore,
    stores,
    addStore,
    updateStoreName,
    updateStoreLogo,
    switchStore,
    logout,
    isDark,
    toggleTheme,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
  const [open, setOpen] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [editingStoreId, setEditingStoreId] = useState<string>();
  const [logoUri, setLogoUri] = useState<string>();
  const [nameError, setNameError] = useState<string>();

  const scrollToForm = () => setScrollToTopSignal((signal) => signal + 1);

  const resetForm = () => {
    setStoreName("");
    setLogoUri(undefined);
    setEditingStoreId(undefined);
    setNameError(undefined);
    setOpen(false);
  };

  const startNewStore = () => {
    resetForm();
    setOpen(true);
    scrollToForm();
  };

  const startEditingStore = (storeId: string) => {
    const store = stores.find((item) => item.id === storeId);
    if (!store) return;
    setEditingStoreId(store.id);
    setStoreName(store.name);
    setLogoUri(store.logoUrl);
    setNameError(undefined);
    setOpen(true);
    scrollToForm();
  };

  const saveStore = async () => {
    if (!storeName.trim()) {
      setNameError("Informe o nome da loja.");
      return;
    }
    try {
      if (editingStoreId) {
        await updateStoreName(editingStoreId, storeName);
        const existingStore = stores.find((store) => store.id === editingStoreId);
        if (logoUri && logoUri !== existingStore?.logoUrl) {
          await updateStoreLogo(editingStoreId, logoUri);
        }
      } else {
        await addStore(storeName, logoUri);
      }
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingStoreId
            ? "Não foi possível atualizar a loja."
            : "Não foi possível cadastrar a loja.",
        ),
      );
      return;
    }
    notifySuccess(editingStoreId ? "Loja atualizada." : "Loja cadastrada.");
    resetForm();
  };

  const confirmLogout = async () => {
    const confirmed = await confirmAction({
      title: "Sair da conta",
      message: "Você precisará entrar novamente com e-mail e senha.",
      confirmLabel: "Sair",
      destructive: true,
    });
    if (!confirmed) return;
    void logout().catch((error) =>
      notifyError(error instanceof Error ? error.message : "Não foi possível sair."),
    );
  };

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Title subtitle={currentUser?.email}>Conta e lojas</Title>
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

      <Card className="mb-5">
        <Text className="text-base" style={{ color: colors.muted }}>
          Usuário ativo
        </Text>
        <Text className="mt-1 text-xl font-bold" style={{ color: colors.text }}>
          {currentUser?.name}
        </Text>
        <Text numberOfLines={1} className="mt-1 text-base" style={{ color: colors.muted }}>
          {currentUser?.email}
        </Text>
        <Text className="mt-3 text-base" style={{ color: colors.muted }}>
          Tema: {isDark ? "escuro" : "claro"} — toque no ícone acima para alternar.
        </Text>
      </Card>

      {open && (
        <Card className="mb-5">
          <Text
            accessibilityRole="header"
            className="mb-4 text-xl font-bold"
            style={{ color: colors.text }}
          >
            {editingStoreId ? "Editar loja" : "Nova loja"}
          </Text>
          <Field
            label={editingStoreId ? "Nome da loja" : "Nome da nova loja"}
            value={storeName}
            onChangeText={(value) => {
              setStoreName(value);
              setNameError(undefined);
            }}
            placeholder="Ex.: Loja do centro"
            required
            error={nameError}
            autoCapitalize="words"
          />
          <StoreLogoPicker
            uri={logoUri}
            onChange={setLogoUri}
            compact={Boolean(editingStoreId)}
            optional
          />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button
                label={editingStoreId ? "Salvar edição" : "Salvar loja"}
                onPress={saveStore}
              />
            </View>
            <View className="flex-1">
              <Button label="Cancelar" onPress={resetForm} secondary />
            </View>
          </View>
        </Card>
      )}

      <Text
        accessibilityRole="header"
        className="mb-3 text-xl font-bold"
        style={{ color: colors.text }}
      >
        Lojas vinculadas
      </Text>
      {stores.length === 0 ? (
        <EmptyState
          title="Nenhuma loja vinculada"
          message="Cadastre uma loja para começar a controlar produtos, vendas e financeiro."
          actionLabel="Cadastrar loja"
          onAction={startNewStore}
        />
      ) : (
        stores.map((store) => {
          const isActive = store.id === currentStore?.id;
          return (
            <Card key={store.id} className="mb-3" tone="surface">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isActive ? `${store.name}, loja ativa` : `Usar a loja ${store.name}`
                }
                accessibilityState={{ selected: isActive }}
                disabled={isActive}
                onPress={() => void switchStore(store.id)}
                className="min-h-[56px] flex-row items-center justify-between gap-3"
                android_ripple={{ color: colors.selectedSurface }}
              >
                <View className="flex-1">
                  <Text
                    numberOfLines={2}
                    className="text-lg font-semibold"
                    style={{ color: colors.text }}
                  >
                    {store.name}
                  </Text>
                  <Text className="mt-1 text-base" style={{ color: colors.muted }}>
                    {isActive ? "Loja ativa" : "Toque para usar esta loja"}
                  </Text>
                </View>
                {isActive && (
                  <View
                    className="flex-row items-center gap-1 rounded-full px-3 py-2"
                    style={{ backgroundColor: colors.selectedSurface }}
                  >
                    <Check color={colors.primaryText} size={16} />
                    <Text className="text-sm font-bold" style={{ color: colors.primaryText }}>
                      Ativa
                    </Text>
                  </View>
                )}
              </Pressable>
              <View className="mt-1 flex-row">
                <ActionLink
                  label="Editar loja"
                  accessibilityLabel={`Editar loja ${store.name}`}
                  onPress={() => startEditingStore(store.id)}
                />
              </View>
            </Card>
          );
        })
      )}

      {!open && stores.length > 0 && (
        <Button label="+ Cadastrar outra loja" onPress={startNewStore} secondary />
      )}
      <View className="mt-6">
        <Button label="Sair deste usuário" onPress={confirmLogout} secondary />
      </View>
    </Screen>
  );
}
