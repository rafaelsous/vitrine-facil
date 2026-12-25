import { useMemo, useRef, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Barcode, ChevronRight, Minus, Plus, TriangleAlert } from "lucide-react-native";
import { StatusBar } from "expo-status-bar";

import {
  ActionButtonPair,
  BottomActionBar,
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  ListCountLabel,
  offlineReason,
  Screen,
  SearchField,
  Title,
  ToggleRow,
  useCloseOnBlur,
  useResetOnBlur,
  useListRefreshControl,
  type BlurNavigation,
  formatIntegerInput,
  formatMoneyInput,
  money,
  moneyInputValue,
  normalizeSearch,
} from "../components/UI";
import { ListSkeleton } from "../components/Skeleton";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { confirmAction } from "../lib/confirm";
import { dismissKeyboard } from "../lib/keyboard";
import { pickProductPhotosFromGallery, takeProductPhoto } from "../lib/productPhotos";
import { canAddProduct, FREE_PRODUCT_LIMIT, isPro, photoLimit } from "../lib/plan";
import {
  BlurredValue,
  LimitBar,
  ProBadge,
  ProLockedRow,
  useProSheet,
  type ProFeature,
} from "../components/ProGate";
import { ProductPhotosField, type PhotoDraft } from "../components/ProductPhotosField";
import { ProductThumbnail } from "../components/ProductThumbnail";
import { ModalKeyboardContainer } from "../components/AppKeyboardAvoidingView";
import { ProductDetailModal } from "../components/DetailModals";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { useIncrementalList } from "../components/useIncrementalList";
import { validateProductForm, type ProductFormErrors } from "../lib/productForm";
import {
  barcodeConflict,
  barcodeConflictMessage,
  barcodeError,
  barcodeSearchText,
  eanCheckDigitWarning,
  nextInternalBarcode,
  nextInternalBarcodes,
  normalizeBarcode,
} from "../lib/barcode";
import { BarcodeScannerModal } from "../components/BarcodeScannerModal";
import { TourTarget, useScreenTour } from "../components/TourOverlay";
import {
  isLowStock,
  isOutOfStock,
  matchesStockFilter,
  summarizeInventoryValue,
  type StockFilter,
} from "../lib/stock";

import { Product, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

const CATEGORIES = ["Roupas", "Calçados", "Bolsas", "Variedades", "Outra"];

/** Rótulos do botão de salvar: visível curto, completo no leitor de tela. */
function saveLabels(editingId: string | undefined) {
  return editingId
    ? { label: "Salvar edição", accessibilityLabel: "Salvar edição" }
    : { label: "Salvar", accessibilityLabel: "Salvar produto" };
}

/** Variações sugeridas no popup, conforme a categoria escolhida. */
const VARIATIONS_BY_CATEGORY: Record<string, string[]> = {
  Roupas: ["PP", "P", "M", "G", "GG", "XG", "36", "38", "40", "42", "44", "46", "48"],
  Calçados: ["33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45"],
  Bolsas: ["Pequena", "Média", "Grande", "Único"],
  Variedades: ["Único"],
  Outra: ["Único"],
};

/** Campos de código por tamanho na folha, atrás de um toque (não polui). */
function VariantCodesFields(
  props: Readonly<{
    isDark: boolean;
    show: boolean;
    onToggle: () => void;
    labels: string[];
    variantBarcodes: Record<string, string>;
    onChangeCode: (label: string, value: string) => void;
    onScanCode: (label: string) => void;
    onGenerateMissing: () => void;
  }>,
) {
  const colors = getThemeColors(props.isDark);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          props.show ? "Ocultar códigos por tamanho" : "Mostrar códigos por tamanho"
        }
        accessibilityState={{ expanded: props.show }}
        onPress={props.onToggle}
        className="mb-2 mt-3 min-h-[48px] flex-row items-center gap-2"
      >
        <Barcode color={colors.primaryText} size={20} />
        <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
          {props.show ? "Ocultar códigos por tamanho" : "Códigos por tamanho"}
        </Text>
      </Pressable>
      {props.show && props.labels.length === 0 ? (
        <Text className="mb-2 text-base" style={{ color: colors.muted }}>
          Escolha as quantidades primeiro: o campo de código aparece para cada tamanho com
          quantidade.
        </Text>
      ) : null}
      {props.show &&
      props.labels.some((label) => !normalizeBarcode(props.variantBarcodes[label])) ? (
        <View className="mb-3">
          <Button
            label="Gerar códigos internos"
            accessibilityLabel="Gerar código interno para os tamanhos sem código"
            secondary
            onPress={props.onGenerateMissing}
          />
          <Text className="mt-2 text-base" style={{ color: colors.muted }}>
            Gera um código VF para cada tamanho ainda sem código, sem repetir os já usados. Depois é
            só imprimir a etiqueta de cada tamanho no detalhe do produto.
          </Text>
        </View>
      ) : null}
      {props.show
        ? props.labels.map((label) => (
            <View key={`code-${label}`} className="mb-2 flex-row items-end gap-3">
              <View style={{ flex: 1 }}>
                <Field
                  label={`Código do tamanho ${label}`}
                  value={props.variantBarcodes[label] ?? ""}
                  onChangeText={(value) => props.onChangeCode(label, normalizeBarcode(value))}
                  placeholder="Opcional"
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </View>
              <View className="mb-4">
                <Button
                  label="Ler"
                  accessibilityLabel={`Ler código do tamanho ${label} com a câmera`}
                  secondary
                  onPress={() => props.onScanCode(label)}
                />
              </View>
            </View>
          ))
        : null}
    </>
  );
}

/** Confere código do produto e dos tamanhos antes de salvar. */
function barcodeFormError(params: {
  products: Product[];
  editingId?: string;
  barcode: string;
  variantBarcodes: Record<string, string>;
  selectedVariants: { label: string }[];
}): string | null {
  const cleanBarcode = normalizeBarcode(params.barcode);
  const codeError = barcodeError(cleanBarcode);
  if (codeError) return codeError;
  const conflict = barcodeConflict(params.products, cleanBarcode, {
    productId: params.editingId,
  });
  if (conflict) return barcodeConflictMessage(cleanBarcode, conflict);
  const seenVariantCodes = new Map<string, string>();
  for (const variant of params.selectedVariants) {
    const variantCode = normalizeBarcode(params.variantBarcodes[variant.label]);
    if (variantCode) {
      const previousLabel = seenVariantCodes.get(variantCode.toLowerCase());
      if (previousLabel) {
        return `O código ${variantCode} está nos tamanhos ${previousLabel} e ${variant.label}. Cada tamanho precisa de um código próprio.`;
      }
      seenVariantCodes.set(variantCode.toLowerCase(), variant.label);
    }
    const variantError = barcodeError(variantCode);
    if (variantError) return `Tamanho ${variant.label}: ${variantError}`;
    const variantConflict = barcodeConflict(params.products, variantCode, {
      productId: params.editingId,
      variantLabel: variant.label,
    });
    if (variantConflict) return barcodeConflictMessage(variantCode, variantConflict);
    if (variantCode && cleanBarcode && variantCode.toLowerCase() === cleanBarcode.toLowerCase()) {
      return `O código ${variantCode} está no produto e no tamanho ${variant.label}. Use um código só em um dos dois.`;
    }
  }
  return null;
}

function stockAlertLabel(isNegative: boolean, isOut: boolean): string {
  if (isNegative) return "Estoque negativo — confira";
  return isOut ? "Esgotado" : "Estoque baixo";
}

function planGate(
  pro: boolean,
  node: React.ReactNode,
  feature: ProFeature,
  showPro: (feature: ProFeature) => void,
) {
  return pro ? (
    node
  ) : (
    <View className="mb-4">
      <ProLockedRow title={feature.title} feature={feature} onPress={showPro} />
    </View>
  );
}

function showInvested(count: number, plan: "free" | "pro" | undefined) {
  return count > 0 && isPro(plan);
}

function appendPhotos(current: PhotoDraft[], uris: string[], limit: number) {
  return [
    ...current,
    ...uris.map((uri, index) => ({ key: `${uri}-${Date.now()}-${index}`, uri })),
  ].slice(0, Math.max(limit, current.length));
}

function productLimitReached(plan: "free" | "pro" | undefined, count: number) {
  return !canAddProduct(plan, count);
}

function InvestedSummary({
  pro,
  invested,
  potential,
  colors,
}: Readonly<{
  pro: boolean;
  invested: number;
  potential: number;
  colors: ReturnType<typeof getThemeColors>;
}>) {
  return (
    <View
      accessible
      accessibilityLabel={
        pro
          ? `Investido em mercadorias: ${money(invested)}. Valor potencial de venda: ${money(potential)}.`
          : "Investido em mercadorias. Recurso do plano Pro."
      }
      className="mb-2"
    >
      <View className="flex-row items-center gap-2">
        <Text className="shrink text-base leading-6" style={{ color: colors.muted }}>
          Investido em mercadorias:{" "}
          <Text className="font-bold" style={{ color: colors.primaryText }}>
            {pro ? money(invested) : <BlurredValue />}
          </Text>
        </Text>
        {!pro && <ProBadge />}
      </View>
      <Text className="text-base leading-6" style={{ color: colors.muted }}>
        Potencial de venda:{" "}
        <Text className="font-bold" style={{ color: colors.primaryText }}>
          {pro ? money(potential) : <BlurredValue />}
        </Text>
      </Text>
    </View>
  );
}

export function ProductsScreen({ navigation }: Readonly<{ navigation?: BlurNavigation }>) {
  const {
    products,
    addProduct,
    updateProduct,
    deleteProduct,
    isDark,
    isStoreDataReady,
    isOnline,
    currentStore,
  } = useApp();
  const offline = isOnline === false;
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Roupas");
  const [customCategory, setCustomCategory] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [stock, setStock] = useState("");
  const [lowStockAt, setLowStockAt] = useState("3");
  // Quantidade por variação (tamanho): { M: 3, G: 2 }. Vazio = sem variações.
  const [variantQuantities, setVariantQuantities] = useState<Record<string, number>>({});
  const [variantsOpen, setVariantsOpen] = useState(false);
  // Foto das quantidades ao abrir a folha de tamanhos: Cancelar volta
  // para ela, sem aplicar o que foi mexido dentro do modal.
  const variantsSnapshot = useRef<Record<string, number>>({});
  const [customVariant, setCustomVariant] = useState("");
  const [color, setColor] = useState("");
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>([]);
  // Interruptor do catálogo: padrão ligado, ela desliga o que não quer mostrar.
  const [visibleInCatalog, setVisibleInCatalog] = useState(true);
  const [removedPhotos, setRemovedPhotos] = useState<{ id: string; path: string }[]>([]);
  const [detailProductId, setDetailProductId] = useState<string>();
  // Código de barras do produto e de cada tamanho (opcionais).
  const [barcode, setBarcode] = useState("");
  const [variantBarcodes, setVariantBarcodes] = useState<Record<string, string>>({});
  const variantBarcodesSnapshot = useRef<Record<string, string>>({});
  const [showVariantCodes, setShowVariantCodes] = useState(false);
  // Leitor aberto para o produto ("product") ou para um tamanho (rótulo).
  const [scannerTarget, setScannerTarget] = useState<string>();
  const proSheet = useProSheet();
  const tour = useScreenTour("produtos", {
    navigation,
    blocked:
      !isStoreDataReady ||
      open ||
      Boolean(detailProductId) ||
      variantsOpen ||
      Boolean(scannerTarget),
  });

  const inventory = useMemo(() => summarizeInventoryValue(products), [products]);
  const lowStockCount = products.filter(isLowStock).length;
  const outOfStockCount = products.filter(isOutOfStock).length;

  const filteredProducts = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return products.filter((product) => {
      if (!matchesStockFilter(product, stockFilter)) return false;
      if (!normalizedQuery) return true;
      return normalizeSearch(
        `${product.name} ${product.category} ${product.color ?? ""} ${product.variants
          .map((variant) => variant.label)
          .join(" ")} ${barcodeSearchText(product)}`,
      ).includes(normalizedQuery);
    });
  }, [products, query, stockFilter]);

  const productList = useIncrementalList(filteredProducts, `${query}|${stockFilter}`);
  const refreshControl = useListRefreshControl("Não foi possível atualizar os produtos.");

  const reset = () => {
    // Cancelar/salvar fecha o teclado junto: sem foco restaurado
    // na busca e sem o pisca da barra inferior ao fechar.
    dismissKeyboard();
    setName("");
    setCategory("Roupas");
    setCustomCategory("");
    setPrice("");
    setCost("");
    setStock("");
    setLowStockAt("3");
    setVariantQuantities({});
    setCustomVariant("");
    setColor("");
    setPhotoDrafts([]);
    setRemovedPhotos([]);
    setVisibleInCatalog(true);
    setBarcode("");
    setVariantBarcodes({});
    setShowVariantCodes(false);
    setScannerTarget(undefined);
    setErrors({});
    setEditingId(undefined);
    setOpen(false);
  };

  // Trocar de aba fecha o formulário: ao voltar, aparece a lista.
  useCloseOnBlur(navigation, () => {
    reset();
    setVariantsOpen(false);
    setDetailProductId(undefined);
  });
  // Busca e filtro de estoque voltam ao padrão ao trocar de aba.
  useResetOnBlur(navigation, () => {
    setQuery("");
    setStockFilter("all");
  });

  const startNew = () => {
    if (productLimitReached(currentStore?.plan, products.length)) {
      proSheet.showPro({
        title: "Produtos ilimitados",
        phrase: `Você chegou aos ${FREE_PRODUCT_LIMIT} produtos do plano gratuito.`,
      });
      return;
    }
    reset();
    setOpen(true);
  };

  const edit = (product: Product) => {
    setEditingId(product.id);
    setName(product.name);
    if (CATEGORIES.includes(product.category)) {
      setCategory(product.category);
      setCustomCategory("");
    } else {
      setCategory("Outra");
      setCustomCategory(product.category);
    }
    setPrice(moneyInputValue(product.price));
    setCost(moneyInputValue(product.cost));
    setStock(String(product.stock));
    setLowStockAt(String(product.lowStockAt));
    setVariantQuantities(
      Object.fromEntries(product.variants.map((variant) => [variant.label, variant.stock])),
    );
    setColor(product.color ?? "");
    // Todas as fotos salvas entram no formulário pelo caminho: a
    // exibição vem do cache local, sem depender de URL assinada.
    setPhotoDrafts(
      product.photos.map((photo) => ({
        key: photo.id,
        uri: photo.url ?? "",
        existingId: photo.id,
        existingPath: photo.path,
      })),
    );
    setRemovedPhotos([]);
    setVisibleInCatalog(product.visibleInCatalog !== false);
    setBarcode(product.barcode ?? "");
    setVariantBarcodes(
      Object.fromEntries(
        product.variants
          .filter((variant) => variant.barcode)
          .map((variant) => [variant.label, variant.barcode as string]),
      ),
    );
    setShowVariantCodes(product.variants.some((variant) => variant.barcode));
    setErrors({});
    setOpen(true);
  };

  const addPhotos = (uris: string[]) =>
    setPhotoDrafts((current) => appendPhotos(current, uris, photoLimit(currentStore?.plan)));

  const handleGallery = async () => {
    try {
      addPhotos(await pickProductPhotosFromGallery(photoDrafts.length));
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível abrir a galeria."));
    }
  };

  const handleCamera = async () => {
    try {
      const uri = await takeProductPhoto();
      if (uri) addPhotos([uri]);
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível abrir a câmera."));
    }
  };

  const handleRemovePhoto = (photo: PhotoDraft) => {
    setPhotoDrafts((current) => current.filter((item) => item.key !== photo.key));
    if (photo.existingId && photo.existingPath) {
      setRemovedPhotos((current) => [
        ...current,
        { id: photo.existingId as string, path: photo.existingPath as string },
      ]);
    }
  };

  const save = async () => {
    const finalCategory = category === "Outra" ? customCategory.trim() : category;
    const {
      errors: nextErrors,
      parsedPrice,
      parsedCost,
      parsedStock,
      parsedLowStockAt,
      selectedVariants,
    } = validateProductForm({
      name,
      finalCategory,
      price,
      cost,
      stock,
      lowStockAt,
      variantQuantities,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const cleanBarcode = normalizeBarcode(barcode);
    const formBarcodeError = barcodeFormError({
      products,
      editingId,
      barcode,
      variantBarcodes,
      selectedVariants,
    });
    if (formBarcodeError) {
      notifyError(formBarcodeError);
      return;
    }

    const data = {
      name: name.trim(),
      category: finalCategory,
      price: parsedPrice,
      cost: parsedCost,
      stock: parsedStock,
      lowStockAt: parsedLowStockAt,
      size: null,
      variants: selectedVariants.map((variant) => ({
        ...variant,
        barcode: normalizeBarcode(variantBarcodes[variant.label]) || null,
      })),
      barcode: cleanBarcode || null,
      color: color.trim() || null,
      visibleInCatalog,
      photoChanges: {
        newUris: photoDrafts.filter((photo) => !photo.existingId).map((photo) => photo.uri),
        removed: removedPhotos,
        keptCount: photoDrafts.filter((photo) => photo.existingId).length,
      },
    };
    try {
      const photoWarning = editingId
        ? await updateProduct(editingId, data)
        : await addProduct(data);
      if (photoWarning) notifyWarning(photoWarning);
      else notifySuccess(editingId ? "Produto atualizado." : "Produto cadastrado.");
      reset();
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingId
            ? "Não foi possível atualizar o produto."
            : "Não foi possível cadastrar o produto.",
        ),
      );
    }
  };

  const confirmDelete = async (product: Product) => {
    const confirmed = await confirmAction({
      title: "Excluir produto",
      message: `Deseja remover "${product.name}"? Produtos já vendidos não podem ser excluídos.`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    void deleteProduct(product.id)
      .then((warning) => {
        if (warning) notifyWarning(warning);
        else notifySuccess("Produto excluído.");
      })
      .catch((error) =>
        notifyError(error instanceof Error ? error.message : "Não foi possível excluir o produto."),
      );
  };

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <Title subtitle="Carregando produtos...">Produtos</Title>
        <ListSkeleton isDark={isDark} />
      </Screen>
    );
  }

  const variantEntries = Object.entries(variantQuantities).filter(([, quantity]) => quantity > 0);
  const variantTotal = variantEntries.reduce((sum, [, quantity]) => sum + quantity, 0);
  const variantSummaryText = variantEntries
    .map(([label, quantity]) => `${label}: ${quantity}`)
    .join(" · ");
  const variationOptions = Array.from(
    new Set([
      ...(VARIATIONS_BY_CATEGORY[category] ?? VARIATIONS_BY_CATEGORY.Outra),
      ...Object.keys(variantQuantities),
    ]),
  );
  const setVariantQuantity = (label: string, quantity: number) =>
    setVariantQuantities((current) => ({
      ...current,
      [label]: Math.max(0, Math.min(9999, quantity)),
    }));

  const openVariants = () => {
    variantsSnapshot.current = { ...variantQuantities };
    variantBarcodesSnapshot.current = { ...variantBarcodes };
    setVariantsOpen(true);
  };
  // Sair sem aplicar (tocar fora ou voltar do Android): volta às
  // quantidades de quando a folha abriu. Sem botão Cancelar, por
  // decisão do Rafael; o par continua Confirmar/Limpar.
  const cancelVariants = () => {
    dismissKeyboard();
    setVariantQuantities(variantsSnapshot.current);
    setVariantBarcodes(variantBarcodesSnapshot.current);
    setCustomVariant("");
    setVariantsOpen(false);
  };

  const renderProduct = (product: Product, index = -1) => {
    const isNegative = product.stock < 0;
    const isOut = product.stock === 0;
    const isLow = !isNegative && !isOut && product.stock <= product.lowStockAt;
    let stockColor: string = colors.success;
    if (isNegative || isOut) stockColor = colors.danger;
    else if (isLow) stockColor = colors.warning;
    const details = [product.category, product.color].filter(Boolean).join(" · ");
    const variantSummary = product.variants
      .map((variant) => `${variant.label}: ${variant.stock}`)
      .join(" · ");
    const row = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ver detalhes de ${product.name}`}
        onPress={() => {
          dismissKeyboard();
          setDetailProductId(product.id);
        }}
        android_ripple={{ color: colors.selectedSurface }}
      >
        <Card className="mb-4">
          <View className="flex-row items-start justify-between gap-3">
            <ProductThumbnail photos={product.photos} isDark={isDark} productName={product.name} />
            <View className="flex-1">
              <Text className="text-lg font-bold" style={{ color: colors.text }}>
                {product.name}
              </Text>
              <Text className="mt-1 text-base" style={{ color: colors.muted }}>
                {details}
              </Text>
              {variantSummary ? (
                <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                  Tamanhos — {variantSummary}
                </Text>
              ) : null}
              <Text className="mt-2 text-lg font-bold" style={{ color: colors.primaryText }}>
                {money(product.price)}
              </Text>
              {product.pending ? (
                <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
                  Pendente de sincronização
                </Text>
              ) : null}
            </View>
            <View className="items-end">
              <Text className="text-lg font-bold" style={{ color: stockColor }}>
                {product.stock} un.
              </Text>
              {(isNegative || isOut || isLow) && (
                <View className="mt-1 flex-row items-center gap-1">
                  <TriangleAlert color={isOut ? colors.danger : colors.warning} size={16} />
                  <Text
                    className="text-sm font-semibold"
                    style={{ color: isOut ? colors.danger : colors.warning }}
                  >
                    {stockAlertLabel(isNegative, isOut)}
                  </Text>
                </View>
              )}
            </View>
          </View>
          <View className="mt-2 flex-row items-center gap-1">
            <Text className="text-sm font-semibold" style={{ color: colors.primaryText }}>
              Ver detalhes
            </Text>
            <ChevronRight color={colors.primaryText} size={16} />
          </View>
        </Card>
      </Pressable>
    );
    return index === 0 ? (
      <TourTarget tour={tour} step={2}>
        {row}
      </TourTarget>
    ) : (
      row
    );
  };

  const renderEmptyList = () => {
    if (products.length === 0) {
      return (
        <EmptyState
          title="Nenhum produto ainda"
          message="Cadastre o primeiro produto pelo botão abaixo para controlar o estoque e registrar vendas."
        />
      );
    }
    let filterMessage = "";
    if (stockFilter === "out") filterMessage = "Nenhum produto esgotado. ";
    else if (stockFilter === "low") filterMessage = "Nenhum produto com estoque baixo. ";
    return (
      <EmptyState
        title="Nada encontrado"
        message={`${filterMessage}Confira a busca ou limpe os filtros para ver todos os produtos.`}
        actionLabel="Limpar busca e filtros"
        onAction={() => {
          setQuery("");
          setStockFilter("all");
        }}
      />
    );
  };

  return (
    <Screen>
      {/* Cabeçalho fixo: título, busca e filtros não rolam; só a lista
          rola. No formulário o título da tela sai: o card já diz
          "Novo/Editar produto" e a altura vai para os campos com o
          teclado aberto. */}
      {!open && (
        <Title
          subtitle={
            products.length === 1
              ? "1 produto cadastrado"
              : `${products.length} produtos cadastrados`
          }
        >
          Produtos
        </Title>
      )}

      {!open && !isPro(currentStore?.plan) && (
        <View className="mb-3">
          <LimitBar used={products.length} limit={FREE_PRODUCT_LIMIT} label="produtos" />
        </View>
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
              {editingId ? "Editar produto" : "Novo produto"}
            </Text>
            <Field
              label="Nome do produto"
              value={name}
              onChangeText={setName}
              placeholder="Ex.: Blusa canelada"
              required
              error={errors.name}
              autoCapitalize="sentences"
            />
            <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
              Categoria
            </Text>
            <View className="mb-4 flex-row flex-wrap gap-y-2">
              {CATEGORIES.map((item) => (
                <Chip
                  key={item}
                  label={item}
                  selected={category === item}
                  onPress={() => setCategory(item)}
                />
              ))}
            </View>
            {category === "Outra" && (
              <Field
                label="Qual categoria?"
                value={customCategory}
                onChangeText={setCustomCategory}
                placeholder="Ex.: Acessórios"
                required
                error={errors.category}
              />
            )}
            <Field
              label="Cor"
              value={color}
              onChangeText={setColor}
              placeholder="Ex.: Azul"
              helperText="Opcional"
            />
            {planGate(
              isPro(currentStore?.plan),
              <>
                <Field
                  label="Código de barras"
                  value={barcode}
                  onChangeText={(value) => setBarcode(normalizeBarcode(value))}
                  placeholder="Leia com a câmera ou digite"
                  helperText={
                    eanCheckDigitWarning(barcode) ??
                    "Opcional. Sem código de fábrica? Gere um código interno e imprima a etiqueta no detalhe do produto."
                  }
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                <View className="mb-4 flex-row gap-3">
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Ler código"
                      accessibilityLabel="Ler código de barras com a câmera"
                      secondary
                      onPress={() => {
                        dismissKeyboard();
                        setScannerTarget("product");
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Gerar interno"
                      accessibilityLabel="Gerar código interno do produto"
                      secondary
                      onPress={() =>
                        setBarcode(nextInternalBarcode(products, Object.values(variantBarcodes)))
                      }
                    />
                  </View>
                </View>
              </>,
              {
                title: "Código de barras",
                phrase: "Leia, gere código interno e imprima etiquetas.",
              },
              proSheet.showPro,
            )}
            <Field
              label="Preço de venda (R$)"
              value={price}
              onChangeText={(value) => setPrice(formatMoneyInput(value))}
              keyboardType="decimal-pad"
              placeholder="Ex.: 49,90"
              required
              error={errors.price}
            />
            <Field
              label="Custo (R$)"
              value={cost}
              onChangeText={(value) => setCost(formatMoneyInput(value))}
              keyboardType="decimal-pad"
              placeholder="Ex.: 25,00"
              helperText="Opcional"
              error={errors.cost}
            />
            <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
              Tamanhos e quantidades
            </Text>
            {variantSummaryText ? (
              <Text className="mb-2 text-base" style={{ color: colors.muted }}>
                {variantSummaryText} — total {variantTotal} un.
              </Text>
            ) : (
              <Text className="mb-2 text-base" style={{ color: colors.muted }}>
                Nenhum tamanho escolhido: vale a quantidade única abaixo.
              </Text>
            )}
            <View className="mb-4">
              <Button
                label={variantSummaryText ? "Editar tamanhos" : "Escolher tamanhos"}
                onPress={openVariants}
                secondary
              />
            </View>
            {!variantSummaryText && (
              <Field
                label="Quantidade em estoque"
                value={stock}
                onChangeText={(value) => setStock(formatIntegerInput(value))}
                keyboardType="number-pad"
                placeholder="Ex.: 10"
                required
                error={errors.stock}
              />
            )}
            <Field
              label="Alertar estoque baixo quando restarem (un.)"
              value={lowStockAt}
              onChangeText={(value) => setLowStockAt(formatIntegerInput(value))}
              keyboardType="number-pad"
              placeholder="Ex.: 3"
              helperText="O produto entra no filtro Estoque baixo ao atingir essa quantidade. Use 0 para não alertar."
              error={errors.lowStockAt}
            />
            <ProductPhotosField
              photos={photoDrafts}
              isDark={isDark}
              disabled={offline}
              maxPhotos={photoLimit(currentStore?.plan)}
              onAddFromGallery={() => void handleGallery()}
              onAddFromCamera={() => void handleCamera()}
              onRemove={handleRemovePhoto}
            />
            <ToggleRow
              label="Mostrar no catálogo"
              detail={
                visibleInCatalog
                  ? "Aparece no catálogo por link quando ele estiver ligado (produto esgotado some sozinho)."
                  : "Oculto do catálogo por link; continua normal no app."
              }
              value={visibleInCatalog}
              onValueChange={setVisibleInCatalog}
              accessibilityLabel="Mostrar produto no catálogo por link"
            />
          </Card>
        </ScrollView>
      ) : (
        <>
          <TourTarget tour={tour} step={1}>
            {showInvested(products.length, currentStore?.plan) && (
              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder="Buscar produto, categoria, cor..."
                accessibilityLabel="Buscar produtos"
              />
            )}
            {products.length > 0 && (
              <View className="mb-2 flex-row flex-wrap gap-y-2">
                <Chip
                  label={`Todos (${products.length})`}
                  selected={stockFilter === "all"}
                  onPress={() => setStockFilter("all")}
                />
                <Chip
                  label={`Estoque baixo (${lowStockCount})`}
                  selected={stockFilter === "low"}
                  onPress={() => setStockFilter("low")}
                />
                <Chip
                  label={`Esgotados (${outOfStockCount})`}
                  selected={stockFilter === "out"}
                  onPress={() => setStockFilter("out")}
                />
              </View>
            )}
          </TourTarget>
          {products.length > 0 && (
            <TourTarget tour={tour} step={3}>
              <InvestedSummary
                pro={isPro(currentStore?.plan)}
                invested={inventory.invested}
                potential={inventory.potentialRevenue}
                colors={colors}
              />
            </TourTarget>
          )}
          <ListCountLabel
            visibleCount={productList.visibleCount}
            totalCount={productList.totalCount}
            itemLabel="produtos"
          />
          <FlatList
            showsVerticalScrollIndicator={false}
            style={{ flex: 1 }}
            data={productList.visibleItems}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => renderProduct(item, index)}
            onEndReached={productList.loadMore}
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
                visibleCount={productList.visibleCount}
                totalCount={productList.totalCount}
                hasMore={productList.hasMore}
                isDark={isDark}
                onLoadMore={productList.loadMore}
                itemLabel="produtos"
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
              ...saveLabels(editingId),
              onPress: save,
              // Produto (novo ou edição, com foto) é online-only:
              // salvar desabilitado com motivo, sem preencher tudo
              // para só falhar no fim.
              disabled: offline,
              disabledReason: offlineReason(offline),
            }}
            secondary={{ label: "Cancelar", onPress: reset }}
          />
        ) : (
          <TourTarget tour={tour} step={0}>
            <Button
              label="Novo produto"
              onPress={startNew}
              disabled={offline}
              disabledReason={offlineReason(offline)}
            />
          </TourTarget>
        )}
      </BottomActionBar>
      {tour.element}
      {proSheet.element}

      <ProductDetailModal
        product={products.find((item) => item.id === detailProductId)}
        isDark={isDark}
        onClose={() => setDetailProductId(undefined)}
        onEdit={(product) => {
          setDetailProductId(undefined);
          edit(product);
        }}
        onDelete={(product) => {
          setDetailProductId(undefined);
          void confirmDelete(product);
        }}
      />
      <Modal
        visible={variantsOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={cancelVariants}
      >
        <StatusBar style="light" />
        <ModalKeyboardContainer
          style={{ justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" }}
        >
          {/* Tocar fora fecha sem aplicar nada (equivalente ao
              cancelar; decisão do Rafael: sem botão Cancelar, o par
              continua Confirmar/Limpar). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar tamanhos sem aplicar"
            onPress={cancelVariants}
            style={{ flex: 1 }}
          />
          <View
            className="rounded-t-3xl px-5 pb-6 pt-5"
            style={{ maxHeight: "85%", backgroundColor: colors.background }}
          >
            <Text
              accessibilityRole="header"
              className="text-xl font-bold"
              style={{ color: colors.text }}
            >
              Tamanhos de {category === "Outra" ? customCategory || "produto" : category}
            </Text>
            <Text className="mb-3 mt-1 text-base" style={{ color: colors.muted }}>
              Informe quantas peças há de cada tamanho. Total: {variantTotal} un.
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {variationOptions.map((label) => {
                const quantity = variantQuantities[label] ?? 0;
                return (
                  <View
                    key={label}
                    className="mb-2 flex-row items-center justify-between rounded-2xl border px-4 py-2"
                    style={{
                      backgroundColor: quantity > 0 ? colors.surface : colors.background,
                      borderColor: quantity > 0 ? colors.primaryText : colors.border,
                      borderWidth: quantity > 0 ? 2 : 1,
                    }}
                  >
                    <Text className="text-lg font-bold" style={{ color: colors.text }}>
                      {label}
                    </Text>
                    <View className="flex-row items-center gap-2">
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Diminuir quantidade do tamanho ${label}`}
                        disabled={quantity === 0}
                        onPress={() => setVariantQuantity(label, quantity - 1)}
                        className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
                        style={{
                          borderColor: colors.inputBorder,
                          opacity: quantity === 0 ? 0.45 : 1,
                        }}
                      >
                        <Minus color={colors.text} size={20} />
                      </Pressable>
                      <TextInput
                        accessibilityLabel={`Quantidade do tamanho ${label}`}
                        value={String(quantity)}
                        onChangeText={(value) =>
                          setVariantQuantity(label, Number(value.replace(/\D/g, "")) || 0)
                        }
                        keyboardType="number-pad"
                        returnKeyType="done"
                        autoCorrect={false}
                        className="min-h-[48px] w-16 rounded-xl border text-center text-lg font-bold"
                        style={{
                          color: colors.text,
                          borderColor: colors.inputBorder,
                          backgroundColor: colors.surface,
                        }}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Aumentar quantidade do tamanho ${label}`}
                        onPress={() => setVariantQuantity(label, quantity + 1)}
                        className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
                        style={{ borderColor: colors.inputBorder }}
                      >
                        <Plus color={colors.text} size={20} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
              <VariantCodesFields
                isDark={isDark}
                show={showVariantCodes}
                onToggle={() => setShowVariantCodes((current) => !current)}
                labels={variationOptions.filter((label) => (variantQuantities[label] ?? 0) > 0)}
                variantBarcodes={variantBarcodes}
                onChangeCode={(label, value) =>
                  setVariantBarcodes((current) => ({ ...current, [label]: value }))
                }
                onScanCode={(label) => {
                  dismissKeyboard();
                  setScannerTarget(label);
                }}
                onGenerateMissing={() => {
                  const labels = variationOptions.filter(
                    (label) => (variantQuantities[label] ?? 0) > 0,
                  );
                  const missing = labels.filter(
                    (label) => !normalizeBarcode(variantBarcodes[label]),
                  );
                  if (missing.length === 0) return;
                  const codes = nextInternalBarcodes(products, missing.length, [
                    barcode,
                    ...Object.values(variantBarcodes),
                  ]);
                  setVariantBarcodes((current) => {
                    const next = { ...current };
                    missing.forEach((label, index) => {
                      next[label] = codes[index];
                    });
                    return next;
                  });
                }}
              />
              <View className="mt-2 flex-row items-end gap-3">
                <View className="flex-1">
                  <Field
                    label="Outro tamanho"
                    value={customVariant}
                    onChangeText={setCustomVariant}
                    placeholder="Ex.: 50, XG1"
                    autoCapitalize="characters"
                    autoCorrect={false}
                  />
                </View>
                <View className="mb-4">
                  <Button
                    label="Adicionar"
                    secondary
                    onPress={() => {
                      const label = customVariant.trim();
                      if (!label) return;
                      if (!(label in variantQuantities)) setVariantQuantity(label, 1);
                      setCustomVariant("");
                    }}
                  />
                </View>
              </View>
            </ScrollView>
            <View className="mt-3">
              <ActionButtonPair
                primary={{
                  label: "Confirmar",
                  accessibilityLabel: "Confirmar tamanhos",
                  onPress: () => {
                    dismissKeyboard();
                    setVariantsOpen(false);
                  },
                }}
                secondary={{
                  label: "Limpar",
                  accessibilityLabel: "Limpar quantidades dos tamanhos",
                  onPress: () => {
                    setVariantQuantities({});
                    setVariantBarcodes({});
                  },
                }}
              />
            </View>
          </View>
        </ModalKeyboardContainer>
      </Modal>
      <BarcodeScannerModal
        visible={scannerTarget !== undefined}
        isDark={isDark}
        title={
          scannerTarget === "product"
            ? "Ler código do produto"
            : `Ler código do tamanho ${scannerTarget ?? ""}`
        }
        onClose={() => setScannerTarget(undefined)}
        onScanned={(code) => {
          if (scannerTarget === "product") setBarcode(code);
          else if (scannerTarget) {
            setVariantBarcodes((current) => ({ ...current, [scannerTarget]: code }));
          }
          setScannerTarget(undefined);
        }}
      />
    </Screen>
  );
}
