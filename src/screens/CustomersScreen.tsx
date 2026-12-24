import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { ChevronRight, MessageCircle, TriangleAlert } from "lucide-react-native";

import {
  ActionButtonPair,
  BottomActionBar,
  Button,
  Card,
  EmptyState,
  Field,
  ListCountLabel,
  offlineReason,
  Screen,
  SearchField,
  Title,
  money,
  useCloseOnBlur,
  useResetOnBlur,
  useListRefreshControl,
  type BlurNavigation,
} from "../components/UI";
import { CustomerDetailModal } from "../components/DetailModals";
import { ListSkeleton } from "../components/Skeleton";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { TourTarget, useScreenTour } from "../components/TourOverlay";
import { useIncrementalList } from "../components/useIncrementalList";
import { customerStats, filterCustomersByQuery, formatPhoneInput } from "../lib/customers";
import { confirmAction } from "../lib/confirm";
import { dismissKeyboard } from "../lib/keyboard";
import { customerBalance, saleHasPendingSync } from "../lib/receivables";
import { errorMessage, notifyError, notifySuccess } from "../lib/toast";
import { Customer, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

function statsText(stats: ReturnType<typeof customerStats>): string {
  if (stats.purchaseCount === 0) return "Nenhuma compra registrada";
  const purchases = stats.purchaseCount === 1 ? "compra" : "compras";
  const top = stats.topCategory ? ` · mais compra ${stats.topCategory}` : "";
  return `${stats.purchaseCount} ${purchases} · ${money(stats.totalPurchased)} no total${top}`;
}

export function CustomersScreen({ navigation }: Readonly<{ navigation?: BlurNavigation }>) {
  const {
    customers,
    sales,
    products,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    isDark,
    isStoreDataReady,
    isOnline,
  } = useApp();
  const offline = isOnline === false;
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [query, setQuery] = useState("");
  const [detailCustomerId, setDetailCustomerId] = useState<string>();
  const tour = useScreenTour("clientes", {
    navigation,
    blocked: !isStoreDataReady || open || Boolean(detailCustomerId),
  });

  const filteredCustomers = useMemo(
    () => filterCustomersByQuery(customers, query),
    [customers, query],
  );

  const customerList = useIncrementalList(filteredCustomers, query);
  const refreshControl = useListRefreshControl("Não foi possível atualizar os clientes.");

  const reset = () => {
    // Cancelar/salvar fecha o teclado junto: sem foco restaurado
    // na busca e sem o pisca da barra inferior ao fechar.
    dismissKeyboard();
    setName("");
    setPhone("");
    setNotes("");
    setNameError(undefined);
    setEditingId(undefined);
    setOpen(false);
  };

  // Trocar de aba fecha o formulário: ao voltar, aparece a lista.
  useCloseOnBlur(navigation, () => {
    reset();
    setDetailCustomerId(undefined);
  });
  // Busca volta ao padrão ao trocar de aba.
  useResetOnBlur(navigation, () => setQuery(""));

  const startNew = () => {
    reset();
    setOpen(true);
  };

  const edit = (customer: Customer) => {
    setEditingId(customer.id);
    setName(customer.name);
    setPhone(formatPhoneInput(customer.phone ?? ""));
    setNotes(customer.notes ?? "");
    setNameError(undefined);
    setOpen(true);
  };

  const save = async () => {
    if (!name.trim()) {
      setNameError("Informe o nome do cliente.");
      return;
    }
    const data = { name: name.trim(), phone: phone.trim() || null, notes: notes.trim() || null };
    try {
      let queued = false;
      if (editingId) await updateCustomer(editingId, data);
      else queued = (await addCustomer(data)).pending === true;
      let successMessage = editingId ? "Cliente atualizado." : "Cliente cadastrado.";
      if (queued) {
        successMessage = "Cliente cadastrado sem conexão: será enviado quando houver internet.";
      }
      notifySuccess(successMessage);
      reset();
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingId
            ? "Não foi possível atualizar o cliente."
            : "Não foi possível cadastrar o cliente.",
        ),
      );
    }
  };

  const confirmDelete = async (customer: Customer) => {
    const balance = customerBalance(sales, customer.id);
    const warning =
      balance > 0
        ? ` Ele tem ${money(balance)} a receber a prazo; as vendas continuam registradas, mas sem cliente vinculado.`
        : " As vendas dele continuam registradas, mas sem cliente vinculado.";
    const confirmed = await confirmAction({
      title: "Excluir cliente",
      message: `Deseja remover "${customer.name}"?${warning}`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    void deleteCustomer(customer.id)
      .then(() => notifySuccess("Cliente excluído."))
      .catch((error) =>
        notifyError(error instanceof Error ? error.message : "Não foi possível excluir o cliente."),
      );
  };

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <Title subtitle="Carregando clientes...">Clientes</Title>
        <ListSkeleton isDark={isDark} />
      </Screen>
    );
  }

  const renderCustomer = (customer: Customer, index = -1) => {
    const balance = customerBalance(sales, customer.id);
    // Mesmo selo da lista de vendas: cliente criado offline ou com
    // venda/pagamento aguardando sincronização, sem abrir o detalhe.
    const hasPendingSync =
      customer.pending === true ||
      sales.some((sale) => sale.customerId === customer.id && saleHasPendingSync(sale));
    const stats = customerStats(sales, products, customer.id);
    const row = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ver detalhes de ${customer.name}`}
        android_ripple={{ color: colors.selectedSurface }}
        onPress={() => {
          dismissKeyboard();
          setDetailCustomerId(customer.id);
        }}
        style={{ borderRadius: 16 }}
      >
        <Card className="mb-4">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text className="text-lg font-bold" style={{ color: colors.text }}>
                {customer.name}
              </Text>
              {customer.phone ? (
                <View className="mt-1 flex-row items-center gap-1">
                  <MessageCircle color={colors.muted} size={15} />
                  <Text className="text-base" style={{ color: colors.muted }}>
                    {formatPhoneInput(customer.phone)}
                  </Text>
                </View>
              ) : null}
              {customer.notes ? (
                <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                  {customer.notes}
                </Text>
              ) : null}
              <Text className="mt-2 text-sm" style={{ color: colors.muted }}>
                {statsText(stats)}
              </Text>
              {hasPendingSync ? (
                <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
                  Pendente de sincronização
                </Text>
              ) : null}
            </View>
            {balance > 0 ? (
              <View className="items-end">
                <View className="flex-row items-center gap-1">
                  <TriangleAlert color={colors.warning} size={16} />
                  <Text className="text-sm font-semibold" style={{ color: colors.warning }}>
                    A receber
                  </Text>
                </View>
                <Text className="mt-1 text-lg font-bold" style={{ color: colors.warning }}>
                  {money(balance)}
                </Text>
              </View>
            ) : null}
          </View>
          <View className="mt-2 flex-row items-center gap-1">
            <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
              Ver detalhes
            </Text>
            <ChevronRight color={colors.primaryText} size={18} />
          </View>
        </Card>
      </Pressable>
    );
    return index === 0 ? (
      <TourTarget tour={tour} step={1}>
        {row}
      </TourTarget>
    ) : (
      row
    );
  };

  const renderEmptyList = () => {
    if (customers.length === 0) {
      return (
        <EmptyState
          title="Nenhum cliente ainda"
          message="Cadastre clientes pelo botão abaixo para vincular cada venda, acompanhar o histórico de compras e controlar as vendas a prazo."
        />
      );
    }
    return (
      <EmptyState
        title="Nada encontrado"
        message="Nenhum cliente combina com a busca. Confira o nome ou telefone, ou limpe a busca."
        actionLabel="Limpar busca"
        onAction={() => setQuery("")}
      />
    );
  };

  return (
    <Screen>
      {/* Cabeçalho fixo: título e busca não rolam; só a lista rola.
          No formulário o título da tela sai e a altura vai para os
          campos com o teclado aberto. */}
      {!open && (
        <Title
          subtitle={
            customers.length === 1
              ? "1 cliente cadastrado"
              : `${customers.length} clientes cadastrados`
          }
        >
          Clientes
        </Title>
      )}

      {open ? (
        /* Formulário em modo foco: rola no espaço da lista e a barra
           inferior vira Salvar/Cancelar, sempre alcançável. */
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <Card className="mb-5">
            <Text
              accessibilityRole="header"
              className="mb-4 text-xl font-bold"
              style={{ color: colors.text }}
            >
              {editingId ? "Editar cliente" : "Novo cliente"}
            </Text>
            <Field
              label="Nome do cliente"
              value={name}
              onChangeText={(value) => {
                setName(value);
                setNameError(undefined);
              }}
              placeholder="Ex.: Maria Silva"
              required
              error={nameError}
              autoCapitalize="words"
              autoComplete="name"
            />
            <Field
              label="Telefone / WhatsApp"
              value={phone}
              onChangeText={(value) => setPhone(formatPhoneInput(value))}
              keyboardType="phone-pad"
              placeholder="Ex.: (11) 98765-4321"
              helperText="Opcional, para cobrar a venda a prazo pelo WhatsApp"
            />
            <Field
              label="Observações"
              value={notes}
              onChangeText={setNotes}
              placeholder="Ex.: paga sempre no dia 5"
              helperText="Opcional"
              autoCapitalize="sentences"
            />
          </Card>
        </ScrollView>
      ) : (
        <>
          {customers.length > 0 && (
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por nome ou telefone..."
              accessibilityLabel="Buscar clientes"
            />
          )}
          <ListCountLabel
            visibleCount={customerList.visibleCount}
            totalCount={customerList.totalCount}
            itemLabel="clientes"
          />
          <FlatList
            showsVerticalScrollIndicator={false}
            style={{ flex: 1 }}
            data={customerList.visibleItems}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => renderCustomer(item, index)}
            onEndReached={customerList.loadMore}
            onEndReachedThreshold={0.4}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            nestedScrollEnabled
            removeClippedSubviews={false}
            contentContainerStyle={{ paddingBottom: 24 }}
            refreshControl={refreshControl}
            ListEmptyComponent={renderEmptyList()}
            ListFooterComponent={
              <ListPaginationFooter
                visibleCount={customerList.visibleCount}
                totalCount={customerList.totalCount}
                hasMore={customerList.hasMore}
                isDark={isDark}
                onLoadMore={customerList.loadMore}
                itemLabel="clientes"
              />
            }
          />
        </>
      )}

      {/* Ação primária fixa inferior, padrão das telas de lista. */}
      <BottomActionBar>
        {open ? (
          <ActionButtonPair
            primary={{
              label: editingId ? "Salvar edição" : "Salvar",
              accessibilityLabel: editingId ? "Salvar edição" : "Salvar cliente",
              onPress: save,
              // Cliente novo entra na fila offline; editar é online-only.
              disabled: offline && Boolean(editingId),
              disabledReason: offlineReason(offline && Boolean(editingId)),
            }}
            secondary={{ label: "Cancelar", onPress: reset }}
          />
        ) : (
          <TourTarget tour={tour} step={0}>
            <Button label="Novo cliente" onPress={startNew} />
          </TourTarget>
        )}
      </BottomActionBar>
      {tour.element}

      <CustomerDetailModal
        customer={customers.find((customer) => customer.id === detailCustomerId) ?? null}
        sales={sales}
        products={products}
        isDark={isDark}
        onClose={() => setDetailCustomerId(undefined)}
        onEdit={(customer) => {
          setDetailCustomerId(undefined);
          edit(customer);
        }}
        onDelete={(customer) => {
          setDetailCustomerId(undefined);
          void confirmDelete(customer);
        }}
      />
    </Screen>
  );
}
