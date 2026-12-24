import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, Search, UserPlus, X } from "lucide-react-native";

import { filterCustomersByQuery, formatPhoneInput } from "../lib/customers";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import type { Customer } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { ActionButtonPair, Button } from "./Button";
import { Field } from "./Field";
import { ListPaginationFooter } from "./ListPaginationFooter";
import { ListCountLabel } from "./ListScreen";
import { ToastViewport } from "./Toast";
import { useIncrementalList } from "./useIncrementalList";
import { ModalKeyboardContainer } from "./AppKeyboardAvoidingView";
import { dismissKeyboard, bottomInsetPadding } from "../lib/keyboard";

type Props = {
  visible: boolean;
  customers: Customer[];
  selectedCustomerId?: string;
  isDark: boolean;
  onClose: () => void;
  onPick: (customer: Customer) => void;
  onQuickAdd: (customer: Omit<Customer, "id">) => Promise<Customer>;
};

/**
 * Seleção de cliente da venda: lista rolável (paginada) dos clientes
 * cadastrados, com busca, e o botão "Cadastrar novo cliente" fixo na
 * parte inferior. O formulário de cadastro só abre ao tocar nesse
 * botão; ao salvar, o novo cliente já fica selecionado.
 */
export function CustomerPickerModal({
  visible,
  customers,
  selectedCustomerId,
  isDark,
  onClose,
  onPick,
  onQuickAdd,
}: Readonly<Props>) {
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickPhone, setQuickPhone] = useState("");

  // Cada abertura começa na lista, sem resíduo da anterior (ajuste de
  // estado durante a renderização, padrão recomendado pelo React).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setQuery("");
      setFormOpen(false);
      setQuickName("");
      setQuickPhone("");
    }
  }

  const filteredCustomers = useMemo(
    () => filterCustomersByQuery(customers, query),
    [customers, query],
  );

  const { visibleItems, visibleCount, totalCount, hasMore, loadMore } = useIncrementalList(
    filteredCustomers,
    query,
  );

  const pick = (customer: Customer) => {
    // Dismiss antes de fechar: o foco não volta para a busca da
    // venda atrás do modal, reabrindo o teclado.
    dismissKeyboard();
    onPick(customer);
  };
  const close = () => {
    dismissKeyboard();
    onClose();
  };

  // Paginação da ScrollView: perto do fim, carrega a próxima página
  // (o botão "Carregar mais" continua valendo).
  const handleCustomersScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 480) {
      loadMore();
    }
  };

  const saveQuickCustomer = async () => {
    if (!quickName.trim()) {
      notifyWarning("Informe o nome do cliente para cadastrar.");
      return;
    }
    try {
      const customer = await onQuickAdd({
        name: quickName.trim(),
        phone: quickPhone.trim() || null,
        notes: null,
      });
      pick(customer);
      notifySuccess("Cliente cadastrado e selecionado.");
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível cadastrar o cliente."));
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <ModalKeyboardContainer style={{ backgroundColor: colors.background }}>
        <View className="px-5" style={{ flex: 1, paddingTop: Math.max(insets.top, 16) + 8 }}>
          <View className="mb-4 flex-row items-center justify-between">
            <Text
              accessibilityRole="header"
              className="flex-1 text-2xl font-bold"
              style={{ color: colors.text }}
            >
              {formOpen ? "Novo cliente" : "Cliente da venda"}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar seleção de cliente"
              onPress={close}
              className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
              style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
            >
              <X color={colors.text} size={22} />
            </Pressable>
          </View>

          {formOpen ? (
            <>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={{ paddingBottom: 24 }}
              >
                <Text className="mb-4 text-base" style={{ color: colors.muted }}>
                  Ao salvar, o cliente já fica selecionado nesta venda.
                </Text>
                <Field
                  label="Nome do cliente"
                  value={quickName}
                  onChangeText={setQuickName}
                  placeholder="Ex.: Maria Silva"
                  required
                  autoCapitalize="words"
                  autoComplete="name"
                />
                <Field
                  label="Telefone / WhatsApp"
                  value={quickPhone}
                  onChangeText={(value) => setQuickPhone(formatPhoneInput(value))}
                  keyboardType="phone-pad"
                  placeholder="Ex.: (11) 98765-4321"
                  helperText="Opcional"
                />
              </ScrollView>
              <View
                className="-mx-5 border-t px-5 pt-3"
                style={{
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  paddingBottom: bottomInsetPadding(insets.bottom, 12),
                  flexShrink: 0,
                }}
              >
                <ActionButtonPair
                  primary={{
                    label: "Cadastrar",
                    accessibilityLabel: "Cadastrar e selecionar",
                    onPress: () => void saveQuickCustomer(),
                  }}
                  secondary={{
                    label: "Voltar",
                    accessibilityLabel: "Voltar para a lista",
                    onPress: () => {
                      dismissKeyboard();
                      setFormOpen(false);
                    },
                  }}
                />
              </View>
            </>
          ) : (
            <>
              <View
                className="mb-3 min-h-[56px] flex-row items-center rounded-3xl border px-4"
                style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
              >
                <Search color={colors.muted} size={20} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Buscar por nome ou telefone..."
                  placeholderTextColor={colors.placeholder}
                  accessibilityLabel="Buscar clientes"
                  returnKeyType="search"
                  autoCorrect={false}
                  className="min-h-[56px] flex-1 px-3 py-3 text-base"
                  style={{ color: colors.text }}
                />
              </View>
              <ListCountLabel
                visibleCount={visibleCount}
                totalCount={totalCount}
                itemLabel="clientes"
              />
              {/* ScrollView comum, NÃO FlatList: mesmo colapso da
                  janela virtualizada no resize do teclado dentro de
                  modal que quebrou o formulário de venda (prints de
                  2026-12-23). Paginação 20 em 20 mantida. */}
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                nestedScrollEnabled
                scrollEventThrottle={200}
                onScroll={handleCustomersScroll}
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {visibleItems.length === 0 ? (
                  <Text className="py-6 text-center text-base" style={{ color: colors.muted }}>
                    {customers.length === 0
                      ? "Nenhum cliente cadastrado ainda. Toque em \u201cCadastrar novo cliente\u201d abaixo."
                      : "Nenhum cliente encontrado com essa busca. Confira o nome ou cadastre um novo abaixo."}
                  </Text>
                ) : (
                  visibleItems.map((customer) => (
                    <Pressable
                      key={customer.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Selecionar cliente ${customer.name}`}
                      accessibilityState={{ selected: customer.id === selectedCustomerId }}
                      onPress={() => pick(customer)}
                      android_ripple={{ color: colors.selectedSurface }}
                      className="mb-2 min-h-[56px] flex-row items-center justify-between rounded-3xl border-2 px-4 py-3"
                      style={{
                        backgroundColor:
                          customer.id === selectedCustomerId
                            ? colors.selectedSurface
                            : colors.surface,
                        borderColor:
                          customer.id === selectedCustomerId ? colors.primaryText : colors.border,
                      }}
                    >
                      <View className="flex-1">
                        <Text className="text-base font-semibold" style={{ color: colors.text }}>
                          {customer.name}
                        </Text>
                        {customer.phone ? (
                          <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
                            {formatPhoneInput(customer.phone)}
                          </Text>
                        ) : null}
                      </View>
                      {customer.id === selectedCustomerId ? (
                        <Check color={colors.primaryText} size={20} />
                      ) : null}
                    </Pressable>
                  ))
                )}
                <ListPaginationFooter
                  visibleCount={visibleCount}
                  totalCount={totalCount}
                  hasMore={hasMore}
                  isDark={isDark}
                  onLoadMore={loadMore}
                  itemLabel="clientes"
                />
              </ScrollView>
              <View
                className="-mx-5 border-t px-5 pt-3"
                style={{
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  paddingBottom: bottomInsetPadding(insets.bottom, 12),
                  flexShrink: 0,
                }}
              >
                <Button
                  label="Cadastrar novo cliente"
                  accessibilityLabel="Cadastrar novo cliente"
                  onPress={() => setFormOpen(true)}
                />
                <View className="mt-2 flex-row items-center justify-center gap-1">
                  <UserPlus color={colors.muted} size={14} />
                  <Text className="text-sm" style={{ color: colors.muted }}>
                    Cadastro rápido, sem sair da venda
                  </Text>
                </View>
              </View>
            </>
          )}
        </View>
      </ModalKeyboardContainer>
      {/* Toast dentro do modal: sem ele, o aviso do cadastro rápido
          (nome vazio ou erro ao salvar) fica atrás desta janela. */}
      <ToastViewport isDark={isDark} />
    </Modal>
  );
}
