import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { ChevronRight, Search } from "lucide-react-native";

import { Button, EmptyState, Screen, Title, money, normalizeSearch } from "../components/UI";
import { formatDateBR } from "../components/DateField";
import { SalesSkeleton } from "../components/ScreenSkeletons";
import { SaleDetailModal } from "../components/DetailModals";
import { SaleFormModal } from "../components/SaleFormModal";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { useIncrementalList } from "../components/useIncrementalList";
import { confirmAction } from "../lib/confirm";
import { saleItemsSummary } from "../lib/saleCart";
import { notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { Sale, useApp } from "../store/AppStore";
import {
  RECEIVABLE_STATUS_LABEL,
  isFiado,
  receivableStatus,
  saleBalance,
} from "../lib/receivables";
import { getThemeColors } from "../theme";

function fiadoStatusLine(sale: Sale): string {
  const status = receivableStatus(sale);
  const balance = saleBalance(sale);
  const parts = [RECEIVABLE_STATUS_LABEL[status]];
  if (balance > 0) parts.push(`saldo ${money(balance)}`);
  if (sale.dueDate) {
    const dueLabel = formatDateBR(new Date(sale.dueDate + "T00:00:00"));
    parts.push(`vence ${dueLabel}`);
  }
  return parts.join(" · ");
}

function SaleHistoryRow({
  sale,
  productName,
  customerName,
  isDark,
  onPress,
}: Readonly<{
  sale: Sale;
  /** Resumo dos itens: primeiro produto + "+N itens" quando há mais. */
  productName: string;
  customerName?: string;
  isDark: boolean;
  onPress: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const status = isFiado(sale) ? receivableStatus(sale) : undefined;
  let statusColor: string = colors.warning;
  if (status === "vencido") statusColor = colors.danger;
  else if (status === "pago") statusColor = colors.success;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ver detalhes da venda de ${productName}`}
      onPress={onPress}
      android_ripple={{ color: colors.selectedSurface }}
      className="mb-3 rounded-2xl border p-4"
      style={{ borderColor: colors.border, backgroundColor: colors.surface }}
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-base font-semibold" style={{ color: colors.text }}>
            {productName}
          </Text>
          <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
            {new Date(sale.date).toLocaleDateString("pt-BR")} · {sale.quantity} un.
            {sale.items.length === 1 && sale.variantLabel
              ? ` · Tam. ${sale.variantLabel}`
              : ""} · {sale.payment}
            {" · "}
            {customerName ?? "Sem cliente"}
          </Text>
          {status ? (
            <Text className="mt-1 text-sm font-semibold" style={{ color: statusColor }}>
              {fiadoStatusLine(sale)}
            </Text>
          ) : null}
        </View>
        <Text className="text-base font-bold" style={{ color: colors.success }}>
          {money(sale.total)}
        </Text>
      </View>
      <View className="mt-1 flex-row items-center gap-1">
        <Text className="text-sm font-semibold" style={{ color: colors.primaryText }}>
          Ver detalhes
        </Text>
        <ChevronRight color={colors.primaryText} size={16} />
      </View>
    </Pressable>
  );
}

/**
 * Vendas abre só com a listagem. Registrar/editar acontece na tela
 * própria do SaleFormModal, aberta pelo botão fixo inferior ou pela
 * edição nos detalhes.
 */
export function SalesScreen({
  navigation,
}: Readonly<{ navigation?: { navigate: (name: string) => void } }>) {
  const {
    products,
    sales,
    customers,
    currentStore,
    deleteSale,
    registerSalePayment,
    isDark,
    isRefreshing,
    refreshCurrentStore,
    isStoreDataReady,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [query, setQuery] = useState("");
  const [detailSaleId, setDetailSaleId] = useState<string>();
  const [formOpen, setFormOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  // Incrementar volta a lista ao topo (ex.: venda recém-registrada).
  const [listResetSignal, setListResetSignal] = useState(0);
  const listRef = useRef<FlatList<Sale>>(null);

  const productNameOf = (sale: Sale) => {
    const firstName =
      products.find((item) => item.id === sale.items[0]?.productId)?.name ?? "Produto removido";
    return saleItemsSummary(firstName, sale.items.length);
  };
  const customerNameOf = (sale: Sale) =>
    customers.find((item) => item.id === sale.customerId)?.name;

  const filteredSales = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return sales;
    return sales.filter((sale) =>
      normalizeSearch(
        `${sale.items
          .map(
            (item) =>
              `${products.find((product) => product.id === item.productId)?.name ?? ""} ${
                item.variantLabel ?? ""
              }`,
          )
          .join(" ")} ${
          customers.find((item) => item.id === sale.customerId)?.name ?? "Sem cliente"
        } ${sale.payment}`,
      ).includes(normalizedQuery),
    );
  }, [sales, products, customers, query]);
  const historyList = useIncrementalList(filteredSales, `${query}|${listResetSignal}`);

  const refresh = async () => {
    try {
      await refreshCurrentStore();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : "Não foi possível atualizar as vendas.");
    }
  };

  const openNewSale = () => {
    if (products.length === 0) {
      notifyWarning("Cadastre um produto na aba Produtos antes de registrar uma venda.");
      navigation?.navigate("Produtos");
      return;
    }
    setEditingSale(null);
    setFormOpen(true);
  };

  const handleSaved = () => {
    setFormOpen(false);
    setEditingSale(null);
    // Nova venda no topo: limpa a busca, reseta a paginação e rola
    // para o início para ela já aparecer na listagem.
    setQuery("");
    setListResetSignal((signal) => signal + 1);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const confirmDelete = async (saleId: string, productName: string) => {
    const confirmed = await confirmAction({
      title: "Excluir venda",
      message: `Excluir a venda de "${productName}"? O estoque será devolvido e o lançamento financeiro removido.`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    void deleteSale(saleId)
      .then(() => notifySuccess("Venda excluída e estoque devolvido."))
      .catch((error) =>
        notifyError(error instanceof Error ? error.message : "Não foi possível excluir a venda."),
      );
  };

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <SalesSkeleton isDark={isDark} />
      </Screen>
    );
  }

  const detailSale = sales.find((item) => item.id === detailSaleId);

  return (
    <Screen>
      <FlatList
        ref={listRef}
        // flex: 1: a lista rola no espaço restante e o botão fixo
        // inferior fica no fluxo, sem cobrir vendas.
        style={{ flex: 1 }}
        data={historyList.visibleItems}
        onEndReached={historyList.loadMore}
        onEndReachedThreshold={0.4}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <SaleHistoryRow
            sale={item}
            productName={productNameOf(item)}
            customerName={customerNameOf(item)}
            isDark={isDark}
            onPress={() => setDetailSaleId(item.id)}
          />
        )}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refresh}
            tintColor={colors.primaryText}
            colors={[colors.primary]}
          />
        }
        ListHeaderComponent={
          <>
            <Title
              subtitle={
                sales.length === 1 ? "1 venda registrada" : `${sales.length} vendas registradas`
              }
            >
              Vendas
            </Title>
            {sales.length > 0 ? (
              <View
                className="mb-4 min-h-[56px] flex-row items-center rounded-3xl border px-4"
                style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
              >
                <Search color={colors.muted} size={20} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Buscar por produto, cliente, pagamento..."
                  placeholderTextColor={colors.placeholder}
                  accessibilityLabel="Buscar vendas"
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
            ) : null}
          </>
        }
        ListEmptyComponent={
          sales.length === 0 ? (
            <EmptyState
              title="Nenhuma venda ainda"
              message={
                products.length === 0
                  ? "Cadastre produtos na aba Produtos e depois registre a primeira venda pelo botão abaixo."
                  : "Toque em Registrar nova venda para fazer a primeira venda da loja."
              }
              actionLabel={products.length === 0 ? "Ir para Produtos" : undefined}
              onAction={products.length === 0 ? () => navigation?.navigate("Produtos") : undefined}
            />
          ) : (
            <EmptyState
              title="Nada encontrado"
              message="Nenhuma venda combina com a busca."
              actionLabel="Limpar busca"
              onAction={() => setQuery("")}
            />
          )
        }
        ListFooterComponent={
          <ListPaginationFooter
            visibleCount={historyList.visibleCount}
            totalCount={historyList.totalCount}
            hasMore={historyList.hasMore}
            isDark={isDark}
            onLoadMore={historyList.loadMore}
            itemLabel="vendas"
          />
        }
      />

      {/* Ação fixa inferior, no fluxo acima da tab bar. */}
      <View
        className="-mx-5 border-t px-5 pb-4 pt-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.border }}
      >
        <Button label="Registrar nova venda" onPress={openNewSale} />
      </View>

      <SaleDetailModal
        sale={detailSale}
        product={products.find((item) => item.id === detailSale?.productId)}
        products={products}
        customer={customers.find((item) => item.id === detailSale?.customerId)}
        storeName={currentStore?.name}
        onRegisterPayment={registerSalePayment}
        isDark={isDark}
        onClose={() => setDetailSaleId(undefined)}
        onEdit={(sale) => {
          setDetailSaleId(undefined);
          setEditingSale(sale);
          setFormOpen(true);
        }}
        onDelete={(sale) => {
          setDetailSaleId(undefined);
          void confirmDelete(sale.id, productNameOf(sale));
        }}
      />

      <SaleFormModal
        visible={formOpen}
        editingSale={editingSale}
        onClose={() => {
          setFormOpen(false);
          setEditingSale(null);
        }}
        onSaved={handleSaved}
      />
    </Screen>
  );
}
