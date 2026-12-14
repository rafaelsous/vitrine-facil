import { useMemo, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Check,
  ChevronRight,
  Minus,
  Plus,
  Search,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react-native";

import { Button, Chip, EmptyState, money, normalizeSearch } from "./UI";
import { DateField } from "./DateField";
import { ProductThumbnail } from "./ProductThumbnail";
import { CustomerPickerModal } from "./CustomerPickerModal";
import { ListPaginationFooter } from "./ListPaginationFooter";
import { useIncrementalList } from "./useIncrementalList";
import { createRequestId } from "../lib/id";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { Product, ProductVariant, Sale, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão", "Fiado"];

/** Date local -> yyyy-MM-dd (coluna date do banco, sem fuso). */
function toISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function pickVariant(
  product: Product | undefined,
  variantId: string | undefined,
  editingSale: Sale | null,
): ProductVariant | undefined {
  if (!product) return undefined;
  return (
    product.variants.find((variant) => variant.id === variantId) ??
    product.variants.find(
      (variant) => variant.stock > 0 || editingSale?.variantId === variant.id,
    ) ??
    product.variants[0]
  );
}

function computeAvailableStock(
  product: Product | undefined,
  selectedVariant: ProductVariant | undefined,
  editingSale: Sale | null,
): number {
  if (selectedVariant) {
    const restored = editingSale?.variantId === selectedVariant.id ? editingSale.quantity : 0;
    return selectedVariant.stock + restored;
  }
  if (!product) return 0;
  const restored = editingSale?.productId === product.id ? editingSale.quantity : 0;
  return product.stock + restored;
}

function saveWarning(params: {
  customerId?: string;
  isFiadoPayment: boolean;
  dueDate: Date | null;
  hasVariants: boolean;
  hasVariant: boolean;
}): string {
  if (!params.customerId) return "Selecione o cliente da venda.";
  if (params.isFiadoPayment && !params.dueDate) return "Informe a data de vencimento do fiado.";
  if (params.hasVariants && !params.hasVariant) return "Selecione o tamanho vendido.";
  return "Selecione um produto com estoque e confira a quantidade.";
}

function canSaveSale(params: {
  hasProduct: boolean;
  customerId?: string;
  isFiadoPayment: boolean;
  dueDate: Date | null;
  hasVariants: boolean;
  hasVariant: boolean;
  quantity: number;
  availableStock: number;
  total: number;
}): boolean {
  return (
    params.hasProduct &&
    Boolean(params.customerId) &&
    (!params.isFiadoPayment || Boolean(params.dueDate)) &&
    (!params.hasVariants || params.hasVariant) &&
    params.quantity >= 1 &&
    params.quantity <= params.availableStock &&
    params.total > 0
  );
}

function SaleProductRow({
  item,
  selected,
  isOut,
  isDark,
  onSelect,
}: Readonly<{
  item: Product;
  selected: boolean;
  isOut: boolean;
  isDark: boolean;
  onSelect: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const isLow = !isOut && item.stock <= item.lowStockAt;
  const variantSummary = item.variants
    .map((variant) => `${variant.label}: ${variant.stock}`)
    .join(" · ");
  const details = [item.category, variantSummary || null, item.color].filter(Boolean).join(" · ");
  let stockColor: string = colors.success;
  if (isOut) stockColor = colors.danger;
  else if (isLow) stockColor = colors.warning;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${money(item.price)}, ${item.stock} disponíveis${isOut ? ", esgotado" : ""}`}
      accessibilityState={{ selected, disabled: isOut }}
      disabled={isOut}
      onPress={onSelect}
      android_ripple={{ color: colors.selectedSurface }}
      className="mb-2 min-h-[64px] rounded-2xl border-2 p-3"
      style={{
        backgroundColor: selected ? colors.selectedSurface : colors.surface,
        borderColor: selected ? colors.primaryText : colors.border,
        // Esgotado só levemente atenuado, para não derrubar o contraste.
        opacity: isOut ? 0.8 : 1,
      }}
    >
      <View className="flex-row items-center justify-between gap-3">
        <ProductThumbnail photos={item.photos} isDark={isDark} size={48} productName={item.name} />
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="shrink text-base font-semibold" style={{ color: colors.text }}>
              {item.name}
            </Text>
            {selected && <Check color={colors.primaryText} size={18} />}
          </View>
          <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
            {details}
          </Text>
        </View>
        <View className="items-end">
          <Text className="text-base font-bold" style={{ color: colors.primaryText }}>
            {money(item.price)}
          </Text>
          <View className="mt-1 flex-row items-center gap-1">
            {(isOut || isLow) && (
              <TriangleAlert color={isOut ? colors.danger : colors.warning} size={14} />
            )}
            <Text className="text-sm font-semibold" style={{ color: stockColor }}>
              {isOut ? "Esgotado" : `${item.stock} disponíveis`}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

type SaleFormFieldsProps = {
  productList: ReturnType<typeof useIncrementalList<Product>>;
  product?: Product;
  editingSale: Sale | null;
  selectedVariant?: ProductVariant;
  quantity: number;
  availableStock: number;
  customerName?: string;
  payment: string;
  dueDate: Date | null;
  isDark: boolean;
  onSelectVariant: (variantId: string) => void;
  onChangeQuantity: (quantity: number) => void;
  onPickCustomer: () => void;
  onChangePayment: (method: string) => void;
  onChangeDueDate: (date: Date | null) => void;
};

/** Campos abaixo da lista de produtos: tamanho, quantidade, cliente, pagamento. */
function SaleFormFields(props: Readonly<SaleFormFieldsProps>) {
  const colors = getThemeColors(props.isDark);
  const {
    productList,
    product,
    editingSale,
    selectedVariant,
    quantity,
    availableStock,
    customerName,
    payment,
    dueDate,
    isDark,
  } = props;
  const hasVariants = (product?.variants.length ?? 0) > 0;
  const isFiadoPayment = payment === "Fiado";
  const setVariantId = props.onSelectVariant;
  const setQuantity = props.onChangeQuantity;
  const selectedCustomer = customerName ? { name: customerName } : undefined;
  const setCustomerPickerOpen = (_open: boolean) => props.onPickCustomer();
  const changePayment = props.onChangePayment;
  const setDueDate = props.onChangeDueDate;
  return (
    <View>
      <ListPaginationFooter
        visibleCount={productList.visibleCount}
        totalCount={productList.totalCount}
        hasMore={productList.hasMore}
        isDark={isDark}
        onLoadMore={productList.loadMore}
        itemLabel="produtos"
      />
      {hasVariants && product ? (
        <>
          <Text className="mb-1 mt-4 text-base font-semibold" style={{ color: colors.text }}>
            Tamanho
          </Text>
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingVertical: 8 }}
          >
            {product.variants.map((variant) => {
              const variantAvailable =
                variant.stock + (editingSale?.variantId === variant.id ? editingSale.quantity : 0);
              return (
                <Chip
                  key={variant.id}
                  label={`${variant.label} (${variantAvailable})`}
                  selected={selectedVariant?.id === variant.id}
                  onPress={() => {
                    setVariantId(variant.id);
                    setQuantity(1);
                  }}
                />
              );
            })}
          </ScrollView>
        </>
      ) : null}
      <Text className="mb-1 mt-4 text-base font-semibold" style={{ color: colors.text }}>
        Quantidade
      </Text>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Diminuir quantidade"
          accessibilityState={{ disabled: quantity <= 1 }}
          disabled={quantity <= 1}
          onPress={() => setQuantity(Math.max(1, quantity - 1))}
          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
          style={{
            borderColor: colors.inputBorder,
            backgroundColor: colors.surface,
            opacity: quantity <= 1 ? 0.6 : 1,
          }}
        >
          <Minus color={colors.text} size={20} />
        </Pressable>
        <Text
          accessibilityLabel={`Quantidade: ${quantity}`}
          className="min-w-[40px] text-center text-lg font-bold"
          style={{ color: colors.text }}
        >
          {quantity}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Aumentar quantidade"
          accessibilityState={{ disabled: quantity >= availableStock }}
          disabled={quantity >= availableStock}
          onPress={() => setQuantity(Math.min(availableStock, quantity + 1))}
          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
          style={{
            borderColor: colors.inputBorder,
            backgroundColor: colors.surface,
            opacity: quantity >= availableStock ? 0.6 : 1,
          }}
        >
          <Plus color={colors.text} size={20} />
        </Pressable>
        <Text className="ml-2 text-base" style={{ color: colors.muted }}>
          {availableStock} disponíveis
        </Text>
      </View>
      <Text className="mb-1 mt-5 text-base font-semibold" style={{ color: colors.text }}>
        Cliente
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          selectedCustomer
            ? `Cliente da venda: ${selectedCustomer.name}. Toque para trocar.`
            : "Selecionar o cliente da venda (obrigatório)"
        }
        onPress={() => setCustomerPickerOpen(true)}
        android_ripple={{ color: colors.selectedSurface }}
        className="min-h-[56px] flex-row items-center gap-2 rounded-3xl border px-4 py-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <UserRound color={colors.primaryText} size={20} />
        <Text
          className="flex-1 text-base"
          style={{ color: selectedCustomer ? colors.text : colors.placeholder }}
        >
          {selectedCustomer?.name ?? "Selecionar cliente (obrigatório)"}
        </Text>
        <ChevronRight color={colors.muted} size={20} />
      </Pressable>
      <Text className="mb-1 mt-5 text-base font-semibold" style={{ color: colors.text }}>
        Forma de pagamento
      </Text>
      <View className="flex-row flex-wrap gap-y-2">
        {PAYMENT_METHODS.map((method) => (
          <Chip
            key={method}
            label={method}
            selected={payment === method}
            onPress={() => changePayment(method)}
          />
        ))}
      </View>
      {isFiadoPayment ? (
        <View className="mt-3 flex-row">
          <DateField
            label="Vencimento do fiado"
            value={dueDate}
            onChange={setDueDate}
            placeholder="Selecionar vencimento"
          />
        </View>
      ) : null}
    </View>
  );
}

function SaleFormHeader({
  query,
  categories,
  category,
  isDark,
  onChangeQuery,
  onChangeCategory,
}: Readonly<{
  query: string;
  categories: string[];
  category: string;
  isDark: boolean;
  onChangeQuery: (query: string) => void;
  onChangeCategory: (category: string) => void;
}>) {
  const colors = getThemeColors(isDark);
  const setQuery = onChangeQuery;
  const setCategory = onChangeCategory;
  return (
    <>
      <Text className="mb-3 text-base" style={{ color: colors.muted }}>
        Pesquise e toque em um produto para vender
      </Text>
      <View
        className="mb-3 min-h-[56px] flex-row items-center rounded-3xl border px-4"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <Search color={colors.muted} size={20} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por nome, categoria, cor..."
          placeholderTextColor={colors.placeholder}
          accessibilityLabel="Buscar produtos para vender"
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
      {/* ScrollView simples, não FlatList aninhada. */}
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 12 }}
      >
        {categories.map((item) => (
          <Chip
            key={item}
            label={item}
            selected={category === item}
            onPress={() => setCategory(item)}
          />
        ))}
      </ScrollView>
    </>
  );
}

function suggestedDueDate(): Date {
  const suggested = new Date();
  suggested.setDate(suggested.getDate() + 30);
  return new Date(suggested.getFullYear(), suggested.getMonth(), suggested.getDate());
}

function saleSuccessMessage(params: {
  editing: boolean;
  isFiadoPayment: boolean;
  total: number;
  customerName?: string;
}): string {
  if (params.editing) return "Venda atualizada: estoque e financeiro ajustados.";
  if (params.isFiadoPayment) {
    return `Venda fiado registrada: ${money(params.total)} a receber de ${params.customerName ?? "cliente"}.`;
  }
  return `Venda registrada: ${money(params.total)} no financeiro.`;
}

function SaleFormFooterBar({
  productName,
  variantLabel,
  total,
  editing,
  canSave,
  saving,
  isDark,
  onConfirm,
  onCancel,
}: Readonly<{
  productName?: string;
  variantLabel?: string | null;
  total: number;
  editing: boolean;
  canSave: boolean;
  saving: boolean;
  isDark: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  return (
    <View
      className="border-t px-5 pt-4"
      style={{
        borderColor: colors.border,
        backgroundColor: colors.surface,
        paddingBottom: Math.max(insets.bottom, 16),
      }}
    >
      <View className="mb-3 flex-row items-center justify-between gap-3">
        <Text
          numberOfLines={1}
          className="flex-1 text-base font-semibold"
          style={{ color: colors.text }}
        >
          {productName ?? "Selecione um produto"}
          {variantLabel ? (
            <Text style={{ color: colors.muted }}> · Tam. {variantLabel}</Text>
          ) : null}
        </Text>
        <Text
          accessibilityLabel={`Total da venda: ${money(total)}`}
          className="text-2xl font-bold"
          style={{ color: colors.primaryText }}
        >
          {money(total)}
        </Text>
      </View>
      <View className="gap-3">
        <Button
          label={editing ? "Salvar edição" : "Confirmar venda"}
          onPress={onConfirm}
          disabled={!canSave || saving}
          loading={saving}
        />
        <Button label="Cancelar" onPress={onCancel} secondary />
      </View>
    </View>
  );
}

function initialFormValues(editingSale: Sale | null) {
  if (!editingSale) {
    return {
      productId: "",
      variantId: undefined as string | undefined,
      quantity: 1,
      payment: "Pix",
      customerId: undefined as string | undefined,
      dueDate: null as Date | null,
    };
  }
  return {
    productId: editingSale.productId,
    variantId: editingSale.variantId ?? undefined,
    quantity: editingSale.quantity,
    payment: PAYMENT_METHODS.includes(editingSale.payment) ? editingSale.payment : "Pix",
    customerId: editingSale.customerId ?? undefined,
    dueDate: editingSale.dueDate ? new Date(`${editingSale.dueDate}T00:00:00`) : null,
  };
}

function filterProducts(products: Product[], query: string, category: string): Product[] {
  const normalizedQuery = normalizeSearch(query);
  return products.filter((product) => {
    const matchesQuery =
      !normalizedQuery ||
      normalizeSearch(
        `${product.name} ${product.category} ${product.color ?? ""} ${product.variants
          .map((variant) => variant.label)
          .join(" ")}`,
      ).includes(normalizedQuery);
    return matchesQuery && (category === "Todas" || product.category === category);
  });
}

/**
 * Tela de registrar/editar venda (modal de tela cheia, mesmo padrão
 * visual dos detalhes). A listagem de Vendas fica limpa; todo o
 * formulário vive aqui. Ao confirmar, fecha e a listagem já mostra a
 * venda; cancelar/voltar fecha sem registrar.
 */
export function SaleFormModal({
  visible,
  editingSale,
  onClose,
  onSaved,
}: Readonly<{
  visible: boolean;
  /** Venda em edição, ou null para registrar uma nova. */
  editingSale: Sale | null;
  onClose: () => void;
  onSaved: () => void;
}>) {
  const { products, customers, addCustomer, addSale, updateSale, isDark } = useApp();
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [payment, setPayment] = useState("Pix");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [customerId, setCustomerId] = useState<string>();
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Identifica esta tentativa de venda: se o toque/retry repetir, o
  // banco reconhece e não duplica venda, estoque nem receita.
  const [saleRequestId, setSaleRequestId] = useState(createRequestId);

  // Cada abertura recomeça limpa (nova venda) ou preenchida (edição),
  // ajustando o estado durante a renderização (sem efeito).
  const openKey = visible ? (editingSale?.id ?? "nova") : "fechado";
  const [previousOpenKey, setPreviousOpenKey] = useState("fechado");
  if (openKey !== previousOpenKey) {
    setPreviousOpenKey(openKey);
    if (visible) {
      setSaleRequestId(createRequestId());
      setQuery("");
      setCategory("Todas");
      setCustomerPickerOpen(false);
      const initial = initialFormValues(editingSale);
      setProductId(initial.productId);
      setVariantId(initial.variantId);
      setQuantity(initial.quantity);
      setPayment(initial.payment);
      setCustomerId(initial.customerId);
      setDueDate(initial.dueDate);
    }
  }

  const categories = useMemo(
    () => ["Todas", ...Array.from(new Set(products.map((product) => product.category)))],
    [products],
  );
  const filteredProducts = useMemo(
    () => filterProducts(products, query, category),
    [products, query, category],
  );
  const productList = useIncrementalList(filteredProducts, `${query}|${category}`);

  const product =
    products.find((item) => item.id === productId) ??
    products.find((item) => item.stock > 0) ??
    products[0];
  const hasVariants = (product?.variants.length ?? 0) > 0;
  const selectedVariant = pickVariant(product, variantId, editingSale);
  const availableStock = computeAvailableStock(product, selectedVariant, editingSale);
  const total = (product?.price ?? 0) * quantity;
  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const isFiadoPayment = payment === "Fiado";
  const canSave = canSaveSale({
    hasProduct: Boolean(product),
    customerId,
    isFiadoPayment,
    dueDate,
    hasVariants,
    hasVariant: Boolean(selectedVariant),
    quantity,
    availableStock,
    total,
  });

  const changePayment = (method: string) => {
    setPayment(method);
    if (method === "Fiado" && !dueDate) setDueDate(suggestedDueDate());
  };

  const save = async () => {
    if (!product || !canSave) {
      notifyWarning(
        saveWarning({
          customerId,
          isFiadoPayment,
          dueDate,
          hasVariants,
          hasVariant: Boolean(selectedVariant),
        }),
      );
      return;
    }
    const sale = {
      productId: product.id,
      variantId: selectedVariant?.id ?? null,
      variantLabel: selectedVariant?.label ?? null,
      quantity,
      total,
      payment,
      clientRequestId: saleRequestId,
      customerId: customerId ?? null,
      dueDate: isFiadoPayment && dueDate ? toISODate(dueDate) : null,
      amountPaid: isFiadoPayment ? 0 : total,
      payments: [],
    };
    setSaving(true);
    try {
      if (editingSale) await updateSale(editingSale.id, sale);
      else await addSale(sale);
      notifySuccess(
        saleSuccessMessage({
          editing: Boolean(editingSale),
          isFiadoPayment,
          total,
          customerName: selectedCustomer?.name,
        }),
      );
      onSaved();
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingSale
            ? "Não foi possível atualizar a venda."
            : "Não foi possível registrar a venda.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/* KAV: o teclado não cobre campos nem o rodapé de confirmar. */}
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ backgroundColor: colors.background }}
      >
        <View
          className="flex-row items-center justify-between px-5 pb-2"
          style={{ paddingTop: Math.max(insets.top, 16) + 8 }}
        >
          <Text
            accessibilityRole="header"
            className="flex-1 text-2xl font-bold"
            style={{ color: colors.text }}
          >
            {editingSale ? "Editar venda" : "Registrar nova venda"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar formulário de venda"
            onPress={onClose}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            <X color={colors.text} size={22} />
          </Pressable>
        </View>

        <FlatList
          // flex: 1: a lista encolhe e o rodapé fica no fluxo, visível.
          style={{ flex: 1 }}
          className="px-5"
          data={productList.visibleItems}
          onEndReached={productList.loadMore}
          onEndReachedThreshold={0.4}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <SaleProductRow
              item={item}
              selected={product?.id === item.id}
              isOut={item.stock === 0 && editingSale?.productId !== item.id}
              isDark={isDark}
              onSelect={() => {
                setProductId(item.id);
                setVariantId(undefined);
                setQuantity(1);
              }}
            />
          )}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          nestedScrollEnabled
          removeClippedSubviews={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={
            <SaleFormHeader
              query={query}
              categories={categories}
              category={category}
              isDark={isDark}
              onChangeQuery={setQuery}
              onChangeCategory={setCategory}
            />
          }
          ListEmptyComponent={
            products.length === 0 ? (
              <EmptyState
                title="Nenhum produto cadastrado"
                message="Cadastre produtos na aba Produtos para começar a vender."
              />
            ) : (
              <EmptyState
                title="Nada encontrado"
                message="Nenhum produto combina com a busca ou categoria selecionada."
                actionLabel="Limpar busca e filtro"
                onAction={() => {
                  setQuery("");
                  setCategory("Todas");
                }}
              />
            )
          }
          ListFooterComponent={
            <SaleFormFields
              productList={productList}
              product={product}
              editingSale={editingSale}
              selectedVariant={selectedVariant}
              quantity={quantity}
              availableStock={availableStock}
              customerName={selectedCustomer?.name}
              payment={payment}
              dueDate={dueDate}
              isDark={isDark}
              onSelectVariant={(variantId) => {
                setVariantId(variantId);
                setQuantity(1);
              }}
              onChangeQuantity={setQuantity}
              onPickCustomer={() => setCustomerPickerOpen(true)}
              onChangePayment={changePayment}
              onChangeDueDate={setDueDate}
            />
          }
        />

        {/* Rodapé no fluxo: total sempre visível e botões empilhados. */}
        <SaleFormFooterBar
          productName={product?.name}
          variantLabel={selectedVariant?.label}
          total={total}
          editing={Boolean(editingSale)}
          canSave={canSave}
          saving={saving}
          isDark={isDark}
          onConfirm={() => void save()}
          onCancel={onClose}
        />

        <CustomerPickerModal
          visible={customerPickerOpen}
          customers={customers}
          selectedCustomerId={customerId}
          isDark={isDark}
          onClose={() => setCustomerPickerOpen(false)}
          onPick={(customer) => {
            setCustomerId(customer.id);
            setCustomerPickerOpen(false);
          }}
          onQuickAdd={addCustomer}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}
