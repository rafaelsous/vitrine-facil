import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { ChevronRight, MessageCircle, Search, TriangleAlert } from "lucide-react-native";

import {
  Button,
  Card,
  EmptyState,
  Field,
  Screen,
  Title,
  money,
  normalizeSearch,
} from "../components/UI";
import { CustomerDetailModal } from "../components/DetailModals";
import { ListSkeleton } from "../components/Skeleton";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { useIncrementalList } from "../components/useIncrementalList";
import { customerStats, formatPhoneInput } from "../lib/customers";
import { confirmAction } from "../lib/confirm";
import { customerBalance } from "../lib/receivables";
import { errorMessage, notifyError, notifySuccess } from "../lib/toast";
import { Customer, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

function statsText(stats: ReturnType<typeof customerStats>): string {
  if (stats.purchaseCount === 0) return "Nenhuma compra registrada";
  const purchases = stats.purchaseCount === 1 ? "compra" : "compras";
  const top = stats.topCategory ? ` · mais compra ${stats.topCategory}` : "";
  return `${stats.purchaseCount} ${purchases} · ${money(stats.totalPurchased)} no total${top}`;
}

export function CustomersScreen() {
  const {
    customers,
    sales,
    products,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    isDark,
    isStoreDataReady,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [query, setQuery] = useState("");
  const [detailCustomerId, setDetailCustomerId] = useState<string>();

  const filteredCustomers = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    const digitsQuery = query.replace(/\D/g, "");
    return customers.filter((customer) => {
      if (!normalizedQuery) return true;
      if (normalizeSearch(customer.name).includes(normalizedQuery)) return true;
      return Boolean(
        digitsQuery && (customer.phone ?? "").replace(/\D/g, "").includes(digitsQuery),
      );
    });
  }, [customers, query]);

  const customerList = useIncrementalList(filteredCustomers, query);

  const reset = () => {
    setName("");
    setPhone("");
    setNotes("");
    setNameError(undefined);
    setEditingId(undefined);
    setOpen(false);
  };

  const startNew = () => {
    reset();
    setOpen(true);
    setScrollToTopSignal((signal) => signal + 1);
  };

  const edit = (customer: Customer) => {
    setEditingId(customer.id);
    setName(customer.name);
    setPhone(formatPhoneInput(customer.phone ?? ""));
    setNotes(customer.notes ?? "");
    setNameError(undefined);
    setOpen(true);
    setScrollToTopSignal((signal) => signal + 1);
  };

  const save = async () => {
    if (!name.trim()) {
      setNameError("Informe o nome do cliente.");
      return;
    }
    const data = { name: name.trim(), phone: phone.trim() || null, notes: notes.trim() || null };
    try {
      if (editingId) await updateCustomer(editingId, data);
      else await addCustomer(data);
      notifySuccess(editingId ? "Cliente atualizado." : "Cliente cadastrado.");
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
        ? ` Ele tem ${money(balance)} a receber no fiado; as vendas continuam registradas, mas sem cliente vinculado.`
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

  const renderCustomerList = () => {
    if (customers.length === 0 && !open) {
      return (
        <View className="mt-5">
          <EmptyState
            title="Nenhum cliente ainda"
            message="Cadastre clientes para vincular cada venda, acompanhar o histórico de compras e controlar o fiado."
            actionLabel="Cadastrar primeiro cliente"
            onAction={startNew}
          />
        </View>
      );
    }
    if (filteredCustomers.length === 0) {
      return (
        <EmptyState
          title="Nada encontrado"
          message="Nenhum cliente combina com a busca. Confira o nome ou telefone, ou limpe a busca."
          actionLabel="Limpar busca"
          onAction={() => setQuery("")}
        />
      );
    }
    return (
      <>
        {customerList.visibleItems.map((customer) => {
          const balance = customerBalance(sales, customer.id);
          const stats = customerStats(sales, products, customer.id);
          return (
            <Pressable
              key={customer.id}
              accessibilityRole="button"
              accessibilityLabel={`Ver detalhes de ${customer.name}`}
              android_ripple={{ color: colors.selectedSurface }}
              onPress={() => setDetailCustomerId(customer.id)}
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
        })}
        <ListPaginationFooter
          visibleCount={customerList.visibleCount}
          totalCount={customerList.totalCount}
          hasMore={customerList.hasMore}
          isDark={isDark}
          onLoadMore={customerList.loadMore}
          itemLabel="clientes"
        />
      </>
    );
  };

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal} onNearEnd={customerList.loadMore}>
      <Title
        subtitle={
          customers.length === 1
            ? "1 cliente cadastrado"
            : `${customers.length} clientes cadastrados`
        }
      >
        Clientes
      </Title>

      {open ? (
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
            keyboardType="numeric"
            placeholder="Ex.: (11) 98765-4321"
            helperText="Opcional, para cobrar o fiado pelo WhatsApp"
          />
          <Field
            label="Observações"
            value={notes}
            onChangeText={setNotes}
            placeholder="Ex.: paga sempre no dia 5"
            helperText="Opcional"
            autoCapitalize="sentences"
          />
          <View className="gap-3">
            <Button label={editingId ? "Salvar edição" : "Salvar cliente"} onPress={save} />
            <Button label="Cancelar" onPress={reset} secondary />
          </View>
        </Card>
      ) : (
        <Button label="+ Novo cliente" onPress={startNew} />
      )}

      {customers.length > 0 && (
        <View
          className="mb-4 mt-5 min-h-[56px] flex-row items-center rounded-2xl border px-4"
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
            className="min-h-[56px] flex-1 px-3 py-3 text-base"
            style={{ color: colors.text }}
          />
          {query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
              onPress={() => setQuery("")}
              className="min-h-[44px] justify-center px-2"
            >
              <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
                Limpar
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {renderCustomerList()}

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
