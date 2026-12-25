import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  Check,
  ChevronRight,
  Minus,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react-native";

import {
  ActionButtonPair,
  Button,
  Chip,
  EmptyState,
  Field,
  ListCountLabel,
  offlineReason,
  formatIntegerInput,
  formatMoneyInput,
  money,
  normalizeSearch,
  parseMoney,
} from "./UI";
import { BarcodeScannerModal, type ScanFeedback } from "./BarcodeScannerModal";
import { barcodeSearchText, findByBarcode } from "../lib/barcode";
import { DateField } from "./DateField";
import { ProductThumbnail } from "./ProductThumbnail";
import { CustomerPickerModal } from "./CustomerPickerModal";
import { ListPaginationFooter } from "./ListPaginationFooter";
import { ToastViewport } from "./Toast";
import { useIncrementalList } from "./useIncrementalList";
import {
  dueDateError,
  parseISODate,
  saleDateError,
  startOfDay,
  suggestedDueDate,
  toISODate,
  todayStart,
} from "../lib/calendar";
import { createRequestId } from "../lib/id";
import { ModalKeyboardContainer } from "./AppKeyboardAvoidingView";
import { dismissKeyboard, bottomInsetPadding } from "../lib/keyboard";
import {
  addCartItem,
  cartAvailableToAdd,
  cartItemMaxQuantity,
  cartQuantity,
  cartTotal,
  changeCartItemVariant,
  setCartItemQuantity,
  type CartItem,
} from "../lib/saleCart";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { isPro } from "../lib/plan";
import { ProLockedButton, useProSheet } from "./ProGate";
import { Product, Sale, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão", "Fiado"];

/** Estoque devolvido pela venda em edição, por produto+tamanho. */
function restoredStockMap(editingSale: Sale | null): Map<string, number> {
  const map = new Map<string, number>();
  editingSale?.items.forEach((item) => {
    const key = `${item.productId}:${item.variantId ?? ""}`;
    map.set(key, (map.get(key) ?? 0) + item.quantity);
  });
  return map;
}

function restoredFor(
  restored: Map<string, number>,
  productId: string,
  variantId?: string | null,
): number {
  return restored.get(`${productId}:${variantId ?? ""}`) ?? 0;
}

/** Estoque atual do tamanho escolhido (ou do produto sem tamanhos). */
function baseStock(product: Product, variantId?: string | null): number {
  if (product.variants.length === 0) return product.stock;
  return product.variants.find((variant) => variant.id === variantId)?.stock ?? 0;
}

function SaleProductRow({
  item,
  inCartQuantity,
  isOut,
  isDark,
  onSelect,
}: Readonly<{
  item: Product;
  inCartQuantity: number;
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
  const outLabel = isOut ? ", esgotado" : "";
  const cartLabel = inCartQuantity > 0 ? ", " + inCartQuantity + " já no carrinho" : "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Adicionar ${item.name} à venda, ${money(item.price)}, ${item.stock} disponíveis${outLabel}${cartLabel}`}
      accessibilityState={{ disabled: isOut }}
      disabled={isOut}
      onPress={onSelect}
      android_ripple={{ color: colors.selectedSurface }}
      className="mb-2 min-h-[64px] rounded-2xl border-2 p-3"
      style={{
        backgroundColor: inCartQuantity > 0 ? colors.selectedSurface : colors.surface,
        borderColor: inCartQuantity > 0 ? colors.primaryText : colors.border,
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
            {inCartQuantity > 0 && <Check color={colors.primaryText} size={18} />}
          </View>
          <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
            {details}
          </Text>
          {inCartQuantity > 0 ? (
            <Text className="mt-1 text-sm font-semibold" style={{ color: colors.primaryText }}>
              No carrinho: {inCartQuantity} un. — toque para adicionar mais
            </Text>
          ) : null}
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

type CartItemRowProps = {
  item: CartItem;
  product?: Product;
  maxQuantity: number;
  restored: Map<string, number>;
  cart: CartItem[];
  isDark: boolean;
  onChangeVariant: (variantId: string, variantLabel: string, maxQuantity: number) => void;
  onChangeQuantity: (quantity: number) => void;
  onRemove: () => void;
};

/** Um item do carrinho: nome, tamanho, quantidade, preço e remover. */
function CartItemRow(props: Readonly<CartItemRowProps>) {
  const colors = getThemeColors(props.isDark);
  const { item, product, maxQuantity } = props;
  const productName = product?.name ?? "Produto removido";
  return (
    <View
      className="mb-2 rounded-2xl border p-3"
      style={{ borderColor: colors.border, backgroundColor: colors.surface }}
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-base font-semibold" style={{ color: colors.text }}>
            {productName}
          </Text>
          <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
            {money(item.unitPrice)} cada · subtotal {money(item.unitPrice * item.quantity)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remover ${productName} da venda`}
          onPress={props.onRemove}
          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
          style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
        >
          <Trash2 color={colors.danger} size={20} />
        </Pressable>
      </View>
      {product && product.variants.length > 0 ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingVertical: 8 }}
        >
          {product.variants.map((variant) => {
            // Estoque total do tamanho (atual + devolvido da edição):
            // é o teto do item ao trocar para este tamanho, já contando
            // a fusão com outro item igual do carrinho.
            const variantTotal =
              variant.stock + restoredFor(props.restored, product.id, variant.id);
            return (
              <Chip
                key={variant.id}
                label={`${variant.label} (${variantTotal})`}
                selected={item.variantId === variant.id}
                onPress={() => props.onChangeVariant(variant.id, variant.label, variantTotal)}
              />
            );
          })}
        </ScrollView>
      ) : null}
      <View className="mt-1 flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Diminuir quantidade de ${productName}`}
          accessibilityState={{ disabled: item.quantity <= 1 }}
          disabled={item.quantity <= 1}
          onPress={() => props.onChangeQuantity(item.quantity - 1)}
          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
          style={{
            borderColor: colors.inputBorder,
            backgroundColor: colors.surface,
            opacity: item.quantity <= 1 ? 0.6 : 1,
          }}
        >
          <Minus color={colors.text} size={20} />
        </Pressable>
        <Text
          accessibilityLabel={`Quantidade de ${productName}: ${item.quantity}`}
          className="min-w-[40px] text-center text-lg font-bold"
          style={{ color: colors.text }}
        >
          {item.quantity}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Aumentar quantidade de ${productName}`}
          accessibilityState={{ disabled: item.quantity >= maxQuantity }}
          disabled={item.quantity >= maxQuantity}
          onPress={() => props.onChangeQuantity(item.quantity + 1)}
          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
          style={{
            borderColor: colors.inputBorder,
            backgroundColor: colors.surface,
            opacity: item.quantity >= maxQuantity ? 0.6 : 1,
          }}
        >
          <Plus color={colors.text} size={20} />
        </Pressable>
        <Text className="ml-2 flex-1 text-base" style={{ color: colors.muted }}>
          {maxQuantity} disponíveis
        </Text>
        <Text className="text-base font-bold" style={{ color: colors.primaryText }}>
          {money(item.unitPrice * item.quantity)}
        </Text>
      </View>
    </View>
  );
}

type SaleFormFieldsProps = {
  productList: ReturnType<typeof useIncrementalList<Product>>;
  cart: CartItem[];
  productsById: Map<string, Product>;
  restored: Map<string, number>;
  customerName?: string;
  saleDate: Date;
  payment: string;
  dueDate: Date | null;
  isDark: boolean;
  onChangeCart: (cart: CartItem[]) => void;
  onPickCustomer: () => void;
  onChangeSaleDate: (date: Date) => void;
  onChangePayment: (method: string) => void;
  onChangeDueDate: (date: Date | null) => void;
};

/** Campos abaixo da lista: itens do carrinho, cliente e pagamento. */
function SaleFormFields(props: Readonly<SaleFormFieldsProps>) {
  const colors = getThemeColors(props.isDark);
  const {
    productList,
    cart,
    productsById,
    restored,
    customerName,
    saleDate,
    payment,
    dueDate,
    isDark,
  } = props;
  const isFiadoPayment = payment === "Fiado";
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
      <Text className="mb-2 mt-4 text-base font-semibold" style={{ color: colors.text }}>
        Itens da venda
      </Text>
      {cart.length === 0 ? (
        <Text className="text-base" style={{ color: colors.muted }}>
          Nenhum produto ainda. Toque nos produtos acima para adicionar à venda — pode ser mais de
          um.
        </Text>
      ) : (
        cart.map((item, index) => {
          const product = productsById.get(item.productId);
          const maxQuantity = product
            ? cartItemMaxQuantity({
                baseStock: baseStock(product, item.variantId),
                restoredStock: restoredFor(restored, item.productId, item.variantId),
                items: cart,
                index,
              })
            : item.quantity;
          return (
            <CartItemRow
              key={`${item.productId}:${item.variantId ?? ""}`}
              item={item}
              product={product}
              maxQuantity={maxQuantity}
              restored={restored}
              cart={cart}
              isDark={isDark}
              onChangeVariant={(variantId, variantLabel, max) =>
                props.onChangeCart(changeCartItemVariant(cart, index, variantId, variantLabel, max))
              }
              onChangeQuantity={(quantity) =>
                props.onChangeCart(setCartItemQuantity(cart, index, quantity, maxQuantity))
              }
              onRemove={() => props.onChangeCart(cart.filter((_, i) => i !== index))}
            />
          );
        })
      )}
      <View className="mt-5 flex-row">
        <DateField
          label="Data da venda"
          value={saleDate}
          maximumDate={todayStart()}
          onChange={(date) => {
            if (date) props.onChangeSaleDate(date);
          }}
        />
      </View>
      <Text className="mb-1 mt-5 text-base font-semibold" style={{ color: colors.text }}>
        Cliente
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          customerName
            ? `Cliente da venda: ${customerName}. Toque para trocar.`
            : "Selecionar o cliente da venda (obrigatório)"
        }
        onPress={props.onPickCustomer}
        android_ripple={{ color: colors.selectedSurface }}
        className="min-h-[56px] flex-row items-center gap-2 rounded-3xl border px-4 py-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <UserRound color={colors.primaryText} size={20} />
        <Text
          className="flex-1 text-base"
          style={{ color: customerName ? colors.text : colors.placeholder }}
        >
          {customerName ?? "Selecionar cliente (obrigatório)"}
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
            label={method === "Fiado" ? "A prazo" : method}
            selected={payment === method}
            onPress={() => props.onChangePayment(method)}
          />
        ))}
      </View>
      {isFiadoPayment ? (
        <View className="mt-3 flex-row">
          <DateField
            label="Vencimento a prazo"
            value={dueDate}
            minimumDate={todayStart()}
            onChange={props.onChangeDueDate}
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
  visibleCount,
  totalCount,
  onChangeQuery,
  onChangeCategory,
  onScanCode,
}: Readonly<{
  query: string;
  categories: string[];
  category: string;
  isDark: boolean;
  visibleCount: number;
  totalCount: number;
  onChangeQuery: (query: string) => void;
  onChangeCategory: (category: string) => void;
  onScanCode: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const { currentStore } = useApp();
  const proSheet = useProSheet();
  return (
    <>
      <Text className="mb-3 text-base" style={{ color: colors.muted }}>
        Toque nos produtos ou leia o código de barras para adicionar à venda (pode ser mais de um)
      </Text>
      <View className="mb-3">
        {isPro(currentStore?.plan) ? (
          <Button
            label="Ler código"
            accessibilityLabel="Ler código de barras para adicionar à venda"
            secondary
            onPress={onScanCode}
          />
        ) : (
          <ProLockedButton
            label="Ler código"
            feature={{
              title: "Leitura de código de barras",
              phrase: "Aponte a câmera e o produto entra na venda.",
            }}
            onPress={proSheet.showPro}
          />
        )}
      </View>
      {proSheet.element}
      <View
        className="mb-3 min-h-[56px] flex-row items-center rounded-3xl border px-4"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <Search color={colors.muted} size={20} />
        <TextInput
          value={query}
          onChangeText={onChangeQuery}
          placeholder="Buscar por nome, categoria, cor..."
          placeholderTextColor={colors.placeholder}
          accessibilityLabel="Buscar produtos para vender"
          returnKeyType="search"
          autoCorrect={false}
          className="min-h-[56px] flex-1 px-3 py-3 text-base"
          style={{ color: colors.text }}
        />
        {query ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpar busca"
            onPress={() => onChangeQuery("")}
            className="min-h-[44px] justify-center px-2"
          >
            <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
              Limpar
            </Text>
          </Pressable>
        ) : null}
      </View>
      {/* Chips em ScrollView horizontal simples. */}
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
            onPress={() => onChangeCategory(item)}
          />
        ))}
      </ScrollView>
      <ListCountLabel visibleCount={visibleCount} totalCount={totalCount} itemLabel="produtos" />
    </>
  );
}

/** Estado vazio da lista de produtos da venda. */
function SaleProductsEmptyState({
  hasProducts,
  onClearFilter,
}: Readonly<{ hasProducts: boolean; onClearFilter: () => void }>) {
  if (!hasProducts) {
    return (
      <EmptyState
        title="Nenhum produto cadastrado"
        message="Cadastre produtos na aba Produtos para começar a vender."
      />
    );
  }
  return (
    <EmptyState
      title="Nada encontrado"
      message="Nenhum produto combina com a busca ou categoria selecionada."
      actionLabel="Limpar busca e filtro"
      onAction={onClearFilter}
    />
  );
}

function saleSuccessMessage(params: {
  editing: boolean;
  isFiadoPayment: boolean;
  total: number;
  customerName?: string;
}): string {
  if (params.editing) return "Venda atualizada: estoque e financeiro ajustados.";
  if (params.isFiadoPayment) {
    return `Venda a prazo registrada: ${money(params.total)} a receber de ${params.customerName ?? "cliente"}.`;
  }
  return `Venda registrada: ${money(params.total)} no financeiro.`;
}

function SaleFormFooterBar({
  itemCount,
  unitCount,
  total,
  editing,
  offlineEditing = false,
  feedback,
  saving,
  isDark,
  onConfirm,
  onCancel,
}: Readonly<{
  itemCount: number;
  unitCount: number;
  total: number;
  editing: boolean;
  /** Editar venda é online-only; registrar nova funciona offline. */
  offlineEditing?: boolean;
  /** Aviso/erro da última tentativa, visível na própria tela. */
  feedback: string | null;
  saving: boolean;
  isDark: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const itemWord = itemCount === 1 ? "item" : "itens";
  const summary =
    itemCount === 0 ? "Nenhum item na venda" : `${itemCount} ${itemWord} · ${unitCount} un.`;
  return (
    <View
      className="border-t px-5 pt-4"
      style={{
        borderColor: colors.border,
        backgroundColor: colors.surface,
        paddingBottom: bottomInsetPadding(insets.bottom, 16),
        flexShrink: 0,
      }}
    >
      <View className="mb-3 flex-row items-center justify-between gap-3">
        <Text
          numberOfLines={1}
          className="flex-1 text-base font-semibold"
          style={{ color: colors.text }}
        >
          {summary}
        </Text>
        <Text
          accessibilityLabel={`Total da venda: ${money(total)}`}
          className="text-2xl font-bold"
          style={{ color: colors.primaryText }}
        >
          {money(total)}
        </Text>
      </View>
      {feedback ? (
        <View
          testID="sale-form-feedback"
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          className="mb-3 flex-row items-start gap-2 rounded-2xl border px-4 py-3"
          style={{ backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }}
        >
          <TriangleAlert color={colors.warning} size={22} />
          <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
            {feedback}
          </Text>
        </View>
      ) : null}
      {/* Sem disabled por canSave: botão desabilitado não recebe o
          toque e a usuária fica sem saber o que falta. Tocar com
          algo faltando mostra o motivo no aviso acima. Exceção:
          editar venda offline, com o motivo escrito abaixo do par. */}
      <ActionButtonPair
        primary={{
          label: editing ? "Salvar edição" : "Confirmar venda",
          onPress: onConfirm,
          disabled: saving || offlineEditing,
          loading: saving,
          disabledReason: offlineReason(offlineEditing),
        }}
        secondary={{ label: "Cancelar", onPress: onCancel }}
      />
    </View>
  );
}

function initialCart(editingSale: Sale | null): CartItem[] {
  if (!editingSale) return [];
  // Edição pré-carrega os itens preservando o preço unitário original.
  return editingSale.items.map((item) => ({
    productId: item.productId,
    variantId: item.variantId ?? null,
    variantLabel: item.variantLabel ?? null,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
  }));
}

function filterProducts(products: Product[], query: string, category: string): Product[] {
  const normalizedQuery = normalizeSearch(query);
  return products.filter((product) => {
    const matchesQuery =
      !normalizedQuery ||
      normalizeSearch(
        `${product.name} ${product.category} ${product.color ?? ""} ${product.variants
          .map((variant) => variant.label)
          .join(" ")} ${barcodeSearchText(product)}`,
      ).includes(normalizedQuery);
    return matchesQuery && (category === "Todas" || product.category === category);
  });
}

/** Carrinho válido para salvar: itens, cliente, vencimento e estoque. */
function cartCanSave(params: {
  cart: CartItem[];
  productsById: Map<string, Product>;
  restored: Map<string, number>;
  customerId?: string;
  saleDate: Date;
  isFiadoPayment: boolean;
  dueDate: Date | null;
  originalDueDate?: Date | null;
  total: number;
}): boolean {
  const { cart, productsById, restored } = params;
  if (cart.length === 0 || !params.customerId || params.total <= 0) return false;
  if (saleDateError(params.saleDate)) return false;
  if (params.isFiadoPayment && dueDateError(params.dueDate, todayStart(), params.originalDueDate)) {
    return false;
  }
  return cart.every((item, index) => {
    const product = productsById.get(item.productId);
    if (!product) return false;
    if (product.variants.length > 0 && !item.variantId) return false;
    const max = cartItemMaxQuantity({
      baseStock: baseStock(product, item.variantId),
      restoredStock: restoredFor(restored, item.productId, item.variantId),
      items: cart,
      index,
    });
    return item.quantity >= 1 && item.quantity <= max;
  });
}

function saveWarningMessage(params: {
  cartLength: number;
  customerId?: string;
  saleDate: Date;
  isFiadoPayment: boolean;
  dueDate: Date | null;
  originalDueDate?: Date | null;
}): string {
  if (params.cartLength === 0) return "Adicione pelo menos um produto à venda.";
  if (!params.customerId) return "Selecione o cliente da venda.";
  const saleError = saleDateError(params.saleDate);
  if (saleError) return saleError;
  if (params.isFiadoPayment) {
    const dueError = dueDateError(params.dueDate, todayStart(), params.originalDueDate);
    if (dueError) return dueError;
  }
  return "Confira os itens da venda: algum produto está sem estoque suficiente.";
}

/**
 * Tela de registrar/editar venda (modal de tela cheia, mesmo padrão
 * visual dos detalhes). A venda é um carrinho: tocar num produto
 * adiciona 1 unidade; tamanho e quantidade se ajustam em "Itens da
 * venda". Ao confirmar, fecha e a listagem já mostra a venda.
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
  const { products, customers, addCustomer, addProduct, addSale, updateSale, isDark, isOnline } =
    useApp();
  const offline = isOnline === false;
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payment, setPayment] = useState("Pix");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [customerId, setCustomerId] = useState<string>();
  const [saleDate, setSaleDate] = useState<Date>(() => todayStart());
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Feedback persistente na tela (além do toast): se o toast ficar
  // atrás de algum modal no aparelho, o motivo continua visível aqui.
  const [feedback, setFeedback] = useState<string | null>(null);
  // Identifica esta tentativa de venda: se o toque/retry repetir, o
  // banco reconhece e não duplica venda, estoque nem receita.
  const [saleRequestId, setSaleRequestId] = useState(createRequestId);
  // Leitor contínuo da venda e cadastro rápido de código desconhecido.
  const [scannerOpen, setScannerOpen] = useState(false);
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const [quickCode, setQuickCode] = useState<string | null>(null);
  const [quickName, setQuickName] = useState("");
  const [quickPrice, setQuickPrice] = useState("");
  const [quickStock, setQuickStock] = useState("1");
  const [quickCategory, setQuickCategory] = useState("Variedades");
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);
  // Produto recém-cadastrado pelo código: entra no carrinho assim que
  // a lista atualizada chegar do banco.
  const pendingQuickCodeRef = useRef<string | null>(null);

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
      setScannerOpen(false);
      setUnknownCode(null);
      setQuickCode(null);
      setFeedback(null);
      setCart(initialCart(editingSale));
      setPayment(
        editingSale && PAYMENT_METHODS.includes(editingSale.payment) ? editingSale.payment : "Pix",
      );
      setCustomerId(editingSale?.customerId ?? undefined);
      // Edição pré-carrega a data da venda; nova venda nasce hoje.
      setSaleDate(editingSale ? startOfDay(new Date(editingSale.date)) : todayStart());
      setDueDate(parseISODate(editingSale?.dueDate));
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
  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );
  const restored = useMemo(() => restoredStockMap(editingSale), [editingSale]);
  const total = cartTotal(cart);
  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const isFiadoPayment = payment === "Fiado";
  // Vencimento original: manter uma venda a prazo antiga já vencida sem trocar
  // a data continua permitido na edição (ver dueDateError).
  const originalDueDate = parseISODate(editingSale?.dueDate);
  const canSave = cartCanSave({
    cart,
    productsById,
    restored,
    customerId,
    saleDate,
    isFiadoPayment,
    dueDate,
    originalDueDate,
    total,
  });

  const changePayment = (method: string) => {
    setFeedback(null);
    setPayment(method);
    if (method === "Fiado" && !dueDate) setDueDate(suggestedDueDate(saleDate));
  };

  /**
   * Toque no produto: adiciona 1 un. (1º tamanho com estoque, se
   * houver). Leitura de código da variante passa o tamanho lido.
   * Retorna o retorno para a câmera, ou null quando adicionou pelo toque.
   */
  const addProductToCart = (product: Product, preferredVariantId?: string): ScanFeedback => {
    const preferred = preferredVariantId
      ? product.variants.find((candidate) => candidate.id === preferredVariantId)
      : undefined;
    const variant =
      product.variants.length === 0
        ? undefined
        : (preferred ??
          product.variants.find(
            (candidate) =>
              cartAvailableToAdd({
                baseStock: candidate.stock,
                restoredStock: restoredFor(restored, product.id, candidate.id),
                items: cart,
                productId: product.id,
                variantId: candidate.id,
              }) > 0,
          ));
    if (product.variants.length > 0 && !variant) {
      notifyWarning(`Sem estoque de ${product.name} para adicionar mais.`);
      return { message: `Sem estoque de ${product.name}.`, ok: false };
    }
    const variantId = variant?.id ?? null;
    const available = cartAvailableToAdd({
      baseStock: baseStock(product, variantId),
      restoredStock: restoredFor(restored, product.id, variantId),
      items: cart,
      productId: product.id,
      variantId,
    });
    if (available < 1) {
      const sizePart = variant ? ` no tamanho ${variant.label}` : "";
      notifyWarning(`Sem estoque de ${product.name}${sizePart} para adicionar mais.`);
      return { message: `Sem estoque de ${product.name}${sizePart}.`, ok: false };
    }
    const inCart =
      cart.find((item) => item.productId === product.id && item.variantId === variantId)
        ?.quantity ?? 0;
    setCart(
      addCartItem(
        cart,
        {
          productId: product.id,
          variantId,
          variantLabel: variant?.label ?? null,
          quantity: 1,
          unitPrice: product.price,
        },
        inCart + available,
      ),
    );
    const sizePart = variant ? ` · Tam. ${variant.label}` : "";
    return {
      message: `Adicionado: ${product.name}${sizePart} — ${money(product.price)}`,
      ok: true,
    };
  };

  // O efeito do cadastro rápido chama a versão atual sem virar dependência.
  const addToCartRef = useRef(addProductToCart);
  useEffect(() => {
    addToCartRef.current = addProductToCart;
  });

  const productIsOut = (product: Product): boolean => {
    if (product.variants.length === 0) {
      return (
        cartAvailableToAdd({
          baseStock: product.stock,
          restoredStock: restoredFor(restored, product.id, null),
          items: cart,
          productId: product.id,
          variantId: null,
        }) < 1
      );
    }
    return product.variants.every(
      (variant) =>
        cartAvailableToAdd({
          baseStock: variant.stock,
          restoredStock: restoredFor(restored, product.id, variant.id),
          items: cart,
          productId: product.id,
          variantId: variant.id,
        }) < 1,
    );
  };

  /** Leitura contínua: achou adiciona e segue lendo; não achou, oferece cadastro. */
  const handleScannedCode = (code: string): ScanFeedback => {
    const match = findByBarcode(products, code);
    if (!match) {
      setUnknownCode(code);
      return { message: `Código ${code} não encontrado.`, ok: false };
    }
    return addProductToCart(match.product, match.variant?.id);
  };

  const openQuickRegister = () => {
    setQuickCode(unknownCode);
    setUnknownCode(null);
    setScannerOpen(false);
    setQuickName("");
    setQuickPrice("");
    setQuickStock("1");
    setQuickCategory("Variedades");
    setQuickError(null);
  };

  const saveQuickProduct = async () => {
    if (!quickCode) return;
    const price = parseMoney(quickPrice);
    const stock = Number(quickStock.replace(/\D/g, "")) || 0;
    if (!quickName.trim()) {
      setQuickError("Informe o nome do produto.");
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setQuickError("Informe um preço válido, como 49,90.");
      return;
    }
    if (stock < 1) {
      setQuickError("Informe pelo menos 1 unidade em estoque para vender agora.");
      return;
    }
    setQuickSaving(true);
    setQuickError(null);
    try {
      const warning = await addProduct({
        name: quickName.trim(),
        category: quickCategory,
        price,
        cost: 0,
        stock,
        lowStockAt: 3,
        size: null,
        color: null,
        variants: [],
        barcode: quickCode,
        visibleInCatalog: true,
      });
      pendingQuickCodeRef.current = quickCode;
      setQuickCode(null);
      if (warning) notifyWarning(warning);
      else notifySuccess("Produto cadastrado e adicionado à venda.");
    } catch (error) {
      setQuickError(errorMessage(error, "Não foi possível cadastrar o produto."));
    } finally {
      setQuickSaving(false);
    }
  };

  // Cadastro rápido salvo: quando o produto aparece na lista, entra
  // no carrinho uma vez só.
  useEffect(() => {
    const pending = pendingQuickCodeRef.current;
    if (!pending) return;
    const match = findByBarcode(products, pending);
    if (!match) return;
    pendingQuickCodeRef.current = null;
    addToCartRef.current(match.product, match.variant?.id);
  }, [products]);

  const save = async () => {
    if (!canSave) {
      const message = saveWarningMessage({
        cartLength: cart.length,
        customerId,
        saleDate,
        isFiadoPayment,
        dueDate,
        originalDueDate,
      });
      setFeedback(message);
      notifyWarning(message);
      return;
    }
    setFeedback(null);
    const first = cart[0];
    const sale = {
      items: cart.map((item) => ({
        productId: item.productId,
        variantId: item.variantId ?? null,
        variantLabel: item.variantLabel ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: Math.round(item.quantity * item.unitPrice * 100) / 100,
      })),
      productId: first.productId,
      variantId: first.variantId ?? null,
      variantLabel: first.variantLabel ?? null,
      quantity: cartQuantity(cart),
      total,
      payment,
      date: toISODate(saleDate),
      clientRequestId: saleRequestId,
      customerId: customerId ?? null,
      dueDate: isFiadoPayment && dueDate ? toISODate(dueDate) : null,
      amountPaid: isFiadoPayment ? 0 : total,
      payments: [],
    };
    setSaving(true);
    try {
      let queued = false;
      if (editingSale) await updateSale(editingSale.id, sale);
      else queued = await addSale(sale);
      // Fecha antes de avisar, para o sucesso nascer já na tela de
      // trás e ficar legível pelo tempo todo (ver ShareProductModal).
      // Dismiss junto: a lista atrás não pode herdar o foco/teclado.
      dismissKeyboard();
      onSaved();
      notifySuccess(
        queued
          ? "Venda registrada sem conexão: será enviada quando houver internet."
          : saleSuccessMessage({
              editing: Boolean(editingSale),
              isFiadoPayment,
              total,
              customerName: selectedCustomer?.name,
            }),
      );
    } catch (error) {
      const message = errorMessage(
        error,
        editingSale ? "Não foi possível atualizar a venda." : "Não foi possível registrar a venda.",
      );
      setFeedback(message);
      notifyError(message);
    } finally {
      setSaving(false);
    }
  };

  // Fechar sempre com dismiss antes: sem isso o foco voltava para a
  // busca da tela de Vendas atrás do modal e o teclado reabria.
  const close = () => {
    dismissKeyboard();
    onClose();
  };

  // Paginação da ScrollView: perto do fim, carrega a próxima página
  // (o botão "Carregar mais" do rodapé da lista continua valendo).
  const handleProductsScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 480) {
      productList.loadMore();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      {/* Altura explícita janela menos teclado (ModalKeyboardContainer)
          e lista de produtos em ScrollView comum: dentro de Modal no
          Expo Go nem flex nem resize sustentam a altura (prints de
          2026-12-23, registrar/editar venda). */}
      <ModalKeyboardContainer style={{ backgroundColor: colors.background }}>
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
            onPress={close}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            <X color={colors.text} size={22} />
          </Pressable>
        </View>

        {/* Busca/filtros fixos (padrão das telas de lista): fora da
            área rolável, focar a busca não rola nem esmaga o
            cabeçalho; só os produtos rolam no espaço restante. */}
        <View className="px-5">
          <SaleFormHeader
            query={query}
            categories={categories}
            category={category}
            isDark={isDark}
            visibleCount={productList.visibleCount}
            totalCount={productList.totalCount}
            onChangeQuery={setQuery}
            onChangeCategory={setCategory}
            onScanCode={() => {
              dismissKeyboard();
              setScannerOpen(true);
            }}
          />
        </View>

        {/* ScrollView comum, NÃO FlatList: a janela virtualizada da
            FlatList colapsava no resize do teclado dentro do modal
            (lista invisível, rodapé logo abaixo do cabeçalho e vão
            vazio até o teclado — prints de 2026-12-23, mesmo com flex
            explícito em toda a cadeia). A paginação 20 em 20 continua:
            só os itens visíveis são renderizados, carregando mais ao
            rolar perto do fim ou pelo botão "Carregar mais". */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          nestedScrollEnabled
          scrollEventThrottle={200}
          onScroll={handleProductsScroll}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        >
          {productList.visibleItems.length === 0 ? (
            <SaleProductsEmptyState
              hasProducts={products.length > 0}
              onClearFilter={() => {
                setQuery("");
                setCategory("Todas");
              }}
            />
          ) : (
            productList.visibleItems.map((item) => (
              <SaleProductRow
                key={item.id}
                item={item}
                inCartQuantity={cart
                  .filter((cartItem) => cartItem.productId === item.id)
                  .reduce((sum, cartItem) => sum + cartItem.quantity, 0)}
                isOut={productIsOut(item)}
                isDark={isDark}
                onSelect={() => addProductToCart(item)}
              />
            ))
          )}
          <SaleFormFields
            productList={productList}
            cart={cart}
            productsById={productsById}
            restored={restored}
            customerName={selectedCustomer?.name}
            saleDate={saleDate}
            payment={payment}
            dueDate={dueDate}
            isDark={isDark}
            onChangeCart={(nextCart) => {
              setFeedback(null);
              setCart(nextCart);
            }}
            onPickCustomer={() => setCustomerPickerOpen(true)}
            onChangeSaleDate={(date) => {
              setFeedback(null);
              setSaleDate(date);
            }}
            onChangePayment={changePayment}
            onChangeDueDate={(date) => {
              setFeedback(null);
              setDueDate(date);
            }}
          />
        </ScrollView>

        {/* Rodapé no fluxo: total sempre visível e botões lado a lado. */}
        <SaleFormFooterBar
          itemCount={cart.length}
          unitCount={cartQuantity(cart)}
          total={total}
          editing={Boolean(editingSale)}
          offlineEditing={offline && Boolean(editingSale)}
          feedback={feedback}
          saving={saving}
          isDark={isDark}
          onConfirm={() => void save()}
          onCancel={close}
        />

        <CustomerPickerModal
          visible={customerPickerOpen}
          customers={customers}
          selectedCustomerId={customerId}
          isDark={isDark}
          onClose={() => setCustomerPickerOpen(false)}
          onPick={(customer) => {
            setFeedback(null);
            setCustomerId(customer.id);
            setCustomerPickerOpen(false);
            setFeedback(null);
          }}
          onQuickAdd={addCustomer}
        />

        <BarcodeScannerModal
          visible={scannerOpen}
          isDark={isDark}
          title="Ler código"
          continuous
          onClose={() => {
            setScannerOpen(false);
            setUnknownCode(null);
          }}
          onScanned={handleScannedCode}
          unknownCode={unknownCode}
          onRegisterUnknown={openQuickRegister}
          onDismissUnknown={() => setUnknownCode(null)}
        />

        {/* Cadastro rápido do código desconhecido: nome, preço e
            estoque bastam para vender agora; o resto edita depois. */}
        <Modal
          visible={quickCode !== null}
          animationType="slide"
          onRequestClose={() => setQuickCode(null)}
        >
          <ModalKeyboardContainer style={{ backgroundColor: colors.background }}>
            <View
              className="flex-row items-center justify-between px-5 pb-2"
              style={{ paddingTop: Math.max(insets.top, 16) + 8, flexShrink: 0 }}
            >
              <Text
                accessibilityRole="header"
                className="flex-1 text-2xl font-bold"
                style={{ color: colors.text }}
              >
                Cadastrar produto
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fechar cadastro rápido"
                onPress={() => {
                  dismissKeyboard();
                  setQuickCode(null);
                }}
                className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
                style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
              >
                <X color={colors.text} size={22} />
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <Text className="mb-4 text-base" style={{ color: colors.muted }}>
                Código {quickCode ?? ""} — ao salvar, o produto já entra nesta venda.
              </Text>
              <Field
                label="Nome do produto"
                value={quickName}
                onChangeText={setQuickName}
                placeholder="Ex.: Blusa canelada"
                required
                autoCapitalize="sentences"
              />
              <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
                Categoria
              </Text>
              <View className="mb-4 flex-row flex-wrap gap-y-2">
                {["Roupas", "Calçados", "Bolsas", "Variedades"].map((item) => (
                  <Chip
                    key={item}
                    label={item}
                    selected={quickCategory === item}
                    onPress={() => setQuickCategory(item)}
                  />
                ))}
              </View>
              <Field
                label="Preço de venda (R$)"
                value={quickPrice}
                onChangeText={(value) => setQuickPrice(formatMoneyInput(value))}
                keyboardType="decimal-pad"
                placeholder="Ex.: 49,90"
                required
              />
              <Field
                label="Quantidade em estoque"
                value={quickStock}
                onChangeText={(value) => setQuickStock(formatIntegerInput(value))}
                keyboardType="number-pad"
                placeholder="Ex.: 10"
                required
              />
              {quickError ? (
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="assertive"
                  className="text-base font-semibold"
                  style={{ color: colors.danger }}
                >
                  {quickError}
                </Text>
              ) : null}
            </ScrollView>
            <View
              className="border-t px-5 pt-4"
              style={{
                borderColor: colors.border,
                backgroundColor: colors.surface,
                paddingBottom: bottomInsetPadding(insets.bottom, 16),
                flexShrink: 0,
              }}
            >
              <ActionButtonPair
                primary={{
                  label: "Cadastrar",
                  accessibilityLabel: "Cadastrar produto e adicionar à venda",
                  onPress: () => void saveQuickProduct(),
                  disabled: quickSaving || offline,
                  disabledReason: offlineReason(offline),
                  loading: quickSaving,
                }}
                secondary={{
                  label: "Voltar",
                  accessibilityLabel: "Voltar sem cadastrar",
                  onPress: () => {
                    dismissKeyboard();
                    setQuickCode(null);
                  },
                }}
              />
            </View>
          </ModalKeyboardContainer>
          <ToastViewport isDark={isDark} />
        </Modal>
      </ModalKeyboardContainer>
      {/* Toast dentro do modal: o da raiz fica atrás da janela nativa
          do Modal, então erro ao salvar a venda não aparecia e a tela
          parecia travar aberta sem explicação. */}
      <ToastViewport isDark={isDark} />
    </Modal>
  );
}
