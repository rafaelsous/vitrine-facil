import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";

import {
  BottomActionBar,
  Button,
  EmptyState,
  ListCountLabel,
  Screen,
  SearchField,
  Title,
  money,
  normalizeSearch,
  useCloseOnBlur,
  useResetOnBlur,
  useListRefreshControl,
} from "../components/UI";
import { formatDateBR } from "../components/DateField";
import { SalesSkeleton } from "../components/ScreenSkeletons";
import { SaleDetailModal } from "../components/DetailModals";
import { SaleFormModal } from "../components/SaleFormModal";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { TourTarget, useScreenTour } from "../components/TourOverlay";
import { useIncrementalList } from "../components/useIncrementalList";
import { confirmAction } from "../lib/confirm";
import { dismissKeyboard } from "../lib/keyboard";
import { saleItemsSummary } from "../lib/saleCart";
import { notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { Sale, useApp } from "../store/AppStore";
import {
  RECEIVABLE_STATUS_LABEL,
  isFiado,
  paymentMethodLabel,
  receivableStatus,
  saleBalance,
  saleHasPendingSync,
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
              : ""} · {paymentMethodLabel(sale.payment)}
            {" · "}
            {customerName ?? "Sem cliente"}
          </Text>
          {saleHasPendingSync(sale) ? (
            <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
              Pendente de sincronização
            </Text>
          ) : null}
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
}: Readonly<{
  navigation?: {
    navigate: (name: string) => void;
    addListener: (event: "blur" | "focus", callback: () => void) => () => void;
  };
}>) {
  const {
    products,
    sales,
    customers,
    currentStore,
    deleteSale,
    registerSalePayment,
    isDark,
    isStoreDataReady,
  } = useApp();
  const [query, setQuery] = useState("");
  const [detailSaleId, setDetailSaleId] = useState<string>();
  const [formOpen, setFormOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  // Incrementar volta a lista ao topo (ex.: venda recém-registrada).
  const [listResetSignal, setListResetSignal] = useState(0);
  const tour = useScreenTour("vendas", {
    navigation,
    blocked: !isStoreDataReady || formOpen || Boolean(detailSaleId),
  });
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
        } ${sale.payment} ${paymentMethodLabel(sale.payment)}`,
      ).includes(normalizedQuery),
    );
  }, [sales, products, customers, query]);
  const historyList = useIncrementalList(filteredSales, `${query}|${listResetSignal}`);
  // Trocar de aba fecha formulário/detalhe: ao voltar, aparece a lista.
  useCloseOnBlur(navigation, () => {
    setFormOpen(false);
    setEditingSale(null);
    setDetailSaleId(undefined);
  });
  // Busca volta ao padrão ao trocar de aba.
  useResetOnBlur(navigation, () => setQuery(""));
  const refreshControl = useListRefreshControl("Não foi possível atualizar as vendas.");

  const openNewSale = () => {
    if (products.length === 0) {
      notifyWarning("Cadastre um produto na aba Produtos antes de registrar uma venda.");
      navigation?.navigate("Produtos");
      return;
    }
    dismissKeyboard();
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
      {/* Cabeçalho fixo: título e busca não rolam; só a lista rola. */}
      <Title
        subtitle={sales.length === 1 ? "1 venda registrada" : `${sales.length} vendas registradas`}
      >
        Vendas
      </Title>
      {sales.length > 0 ? (
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por produto, cliente, pagamento..."
          accessibilityLabel="Buscar vendas"
        />
      ) : null}
      <ListCountLabel
        visibleCount={historyList.visibleCount}
        totalCount={historyList.totalCount}
        itemLabel="vendas"
      />
      <FlatList
        showsVerticalScrollIndicator={false}
        ref={listRef}
        // flex: 1: a lista rola no espaço restante e o botão fixo
        // inferior fica no fluxo, sem cobrir vendas.
        style={{ flex: 1 }}
        data={historyList.visibleItems}
        onEndReached={historyList.loadMore}
        onEndReachedThreshold={0.4}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => {
          const row = (
            <SaleHistoryRow
              sale={item}
              productName={productNameOf(item)}
              customerName={customerNameOf(item)}
              isDark={isDark}
              onPress={() => {
                dismissKeyboard();
                setDetailSaleId(item.id);
              }}
            />
          );
          return index === 0 ? (
            <TourTarget tour={tour} step={2}>
              {row}
            </TourTarget>
          ) : (
            row
          );
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={refreshControl}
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

      {/* Ação primária fixa inferior, padrão das telas de lista. */}
      <BottomActionBar>
        <TourTarget tour={tour} step={0}>
          <Button label="Registrar nova venda" onPress={openNewSale} />
        </TourTarget>
      </BottomActionBar>
      {tour.element}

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
