import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronRight, Minus, Plus, Search, TriangleAlert } from "lucide-react-native";

import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Screen,
  Title,
  formatMoneyInput,
  money,
  moneyInputValue,
  normalizeSearch,
} from "../components/UI";
import { ListSkeleton } from "../components/Skeleton";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { confirmAction } from "../lib/confirm";
import { pickProductPhotosFromGallery, takeProductPhoto } from "../lib/productPhotos";
import { ProductPhotosField, type PhotoDraft } from "../components/ProductPhotosField";
import { ProductThumbnail } from "../components/ProductThumbnail";
import { ProductDetailModal } from "../components/DetailModals";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { useIncrementalList } from "../components/useIncrementalList";
import { validateProductForm, type ProductFormErrors } from "../lib/productForm";
import { isLowStock, isOutOfStock, matchesStockFilter, type StockFilter } from "../lib/stock";

import { Product, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

const CATEGORIES = ["Roupas", "Calçados", "Bolsas", "Variedades", "Outra"];

/** Variações sugeridas no popup, conforme a categoria escolhida. */
const VARIATIONS_BY_CATEGORY: Record<string, string[]> = {
  Roupas: ["PP", "P", "M", "G", "GG", "XG", "36", "38", "40", "42", "44", "46", "48"],
  Calçados: ["33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45"],
  Bolsas: ["Pequena", "Média", "Grande", "Único"],
  Variedades: ["Único"],
  Outra: ["Único"],
};
export function ProductsScreen() {
  const { products, addProduct, updateProduct, deleteProduct, isDark, isStoreDataReady } = useApp();
  const colors = getThemeColors(isDark);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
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
  const [customVariant, setCustomVariant] = useState("");
  const [color, setColor] = useState("");
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>([]);
  const [removedPhotos, setRemovedPhotos] = useState<{ id: string; path: string }[]>([]);
  const [detailProductId, setDetailProductId] = useState<string>();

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
          .join(" ")}`,
      ).includes(normalizedQuery);
    });
  }, [products, query, stockFilter]);

  const productList = useIncrementalList(filteredProducts, `${query}|${stockFilter}`);

  const scrollToForm = () => setScrollToTopSignal((signal) => signal + 1);

  const reset = () => {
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
    setErrors({});
    setEditingId(undefined);
    setOpen(false);
  };

  const startNew = () => {
    reset();
    setOpen(true);
    scrollToForm();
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
    setPhotoDrafts(
      product.photos
        .filter((photo) => photo.url)
        .map((photo) => ({
          key: photo.id,
          uri: photo.url as string,
          existingId: photo.id,
          existingPath: photo.path,
        })),
    );
    setRemovedPhotos([]);
    setErrors({});
    setOpen(true);
    scrollToForm();
  };

  const addPhotos = (uris: string[]) =>
    setPhotoDrafts((current) => [
      ...current,
      ...uris.map((uri, index) => ({ key: `${uri}-${Date.now()}-${index}`, uri })),
    ]);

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

    const data = {
      name: name.trim(),
      category: finalCategory,
      price: parsedPrice,
      cost: parsedCost,
      stock: parsedStock,
      lowStockAt: parsedLowStockAt,
      size: null,
      variants: selectedVariants,
      color: color.trim() || null,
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
      .then(() => notifySuccess("Produto excluído."))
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

  const renderProductList = () => {
    if (products.length === 0 && !open) {
      return (
        <View className="mt-5">
          <EmptyState
            title="Nenhum produto ainda"
            message="Cadastre o primeiro produto para controlar o estoque e registrar vendas."
            actionLabel="Cadastrar primeiro produto"
            onAction={startNew}
          />
        </View>
      );
    }
    if (filteredProducts.length === 0) {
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
    }
    return (
      <>
        {productList.visibleItems.map((product) => {
          const isOut = product.stock === 0;
          const isLow = !isOut && product.stock <= product.lowStockAt;
          let stockColor: string = colors.success;
          if (isOut) stockColor = colors.danger;
          else if (isLow) stockColor = colors.warning;
          const details = [product.category, product.color].filter(Boolean).join(" · ");
          const variantSummary = product.variants
            .map((variant) => `${variant.label}: ${variant.stock}`)
            .join(" · ");
          return (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              accessibilityLabel={`Ver detalhes de ${product.name}`}
              onPress={() => setDetailProductId(product.id)}
              android_ripple={{ color: colors.selectedSurface }}
            >
              <Card className="mb-4">
                <View className="flex-row items-start justify-between gap-3">
                  <ProductThumbnail
                    photos={product.photos}
                    isDark={isDark}
                    productName={product.name}
                  />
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
                  </View>
                  <View className="items-end">
                    <Text className="text-lg font-bold" style={{ color: stockColor }}>
                      {product.stock} un.
                    </Text>
                    {(isOut || isLow) && (
                      <View className="mt-1 flex-row items-center gap-1">
                        <TriangleAlert color={isOut ? colors.danger : colors.warning} size={16} />
                        <Text
                          className="text-sm font-semibold"
                          style={{ color: isOut ? colors.danger : colors.warning }}
                        >
                          {isOut ? "Esgotado" : "Estoque baixo"}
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
        })}
        <ListPaginationFooter
          visibleCount={productList.visibleCount}
          totalCount={productList.totalCount}
          hasMore={productList.hasMore}
          isDark={isDark}
          onLoadMore={productList.loadMore}
          itemLabel="produtos"
        />
      </>
    );
  };

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal} onNearEnd={productList.loadMore}>
      <Title
        subtitle={
          products.length === 1 ? "1 produto cadastrado" : `${products.length} produtos cadastrados`
        }
      >
        Produtos
      </Title>

      {open ? (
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
          <Field
            label="Preço de venda (R$)"
            value={price}
            onChangeText={(value) => setPrice(formatMoneyInput(value))}
            keyboardType="numeric"
            placeholder="Ex.: 49,90"
            required
            error={errors.price}
          />
          <Field
            label="Custo (R$)"
            value={cost}
            onChangeText={(value) => setCost(formatMoneyInput(value))}
            keyboardType="numeric"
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
              onPress={() => setVariantsOpen(true)}
              secondary
            />
          </View>
          {!variantSummaryText && (
            <Field
              label="Quantidade em estoque"
              value={stock}
              onChangeText={(value) => setStock(value.replace(/\D/g, ""))}
              keyboardType="numeric"
              placeholder="Ex.: 10"
              required
              error={errors.stock}
            />
          )}
          <Field
            label="Alertar estoque baixo quando restarem (un.)"
            value={lowStockAt}
            onChangeText={(value) => setLowStockAt(value.replace(/\D/g, ""))}
            keyboardType="numeric"
            placeholder="Ex.: 3"
            helperText="O produto entra no filtro Estoque baixo ao atingir essa quantidade. Use 0 para não alertar."
            error={errors.lowStockAt}
          />
          <ProductPhotosField
            photos={photoDrafts}
            isDark={isDark}
            onAddFromGallery={() => void handleGallery()}
            onAddFromCamera={() => void handleCamera()}
            onRemove={handleRemovePhoto}
          />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button label={editingId ? "Salvar edição" : "Salvar produto"} onPress={save} />
            </View>
            <View className="flex-1">
              <Button label="Cancelar" onPress={reset} secondary />
            </View>
          </View>
        </Card>
      ) : (
        <Button label="+ Novo produto" onPress={startNew} />
      )}

      {products.length > 0 && (
        <View
          className="mb-4 mt-5 min-h-[56px] flex-row items-center rounded-2xl border px-4"
          style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
        >
          <Search color={colors.muted} size={20} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar produto, categoria, cor..."
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Buscar produtos"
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

      {products.length > 0 && (
        <View className="mb-4 flex-row flex-wrap gap-y-2">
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

      {renderProductList()}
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
        onRequestClose={() => setVariantsOpen(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ backgroundColor: "rgba(0,0,0,0.45)" }}
        >
          <View
            className="max-h-[85%] rounded-t-3xl px-5 pb-6 pt-5"
            style={{ backgroundColor: colors.background }}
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
            <ScrollView keyboardShouldPersistTaps="handled">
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
                        keyboardType="numeric"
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
              <View className="mt-2 flex-row items-end gap-3">
                <View className="flex-1">
                  <Field
                    label="Outro tamanho"
                    value={customVariant}
                    onChangeText={setCustomVariant}
                    placeholder="Ex.: 50, XG1"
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
            <View className="mt-3 flex-row gap-3">
              <View className="flex-1">
                <Button label="Confirmar tamanhos" onPress={() => setVariantsOpen(false)} />
              </View>
              <View className="flex-1">
                <Button label="Limpar" secondary onPress={() => setVariantQuantities({})} />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}
