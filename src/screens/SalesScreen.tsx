import React, { useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Check, ChevronRight, Minus, Plus, Search, TriangleAlert } from "lucide-react-native";

import {
  Button,
  Card,
  Chip,
  EmptyState,
  Screen,
  Title,
  money,
  normalizeSearch,
} from "../components/UI";
import { SalesSkeleton } from "../components/ScreenSkeletons";
import { ProductThumbnail } from "../components/ProductThumbnail";
import { SaleDetailModal } from "../components/DetailModals";

import { createRequestId } from "../lib/id";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { Product, ProductVariant, Sale, useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão", "Fiado"];

function pickVariant(
  product: Product | undefined,
  variantId: string | undefined,
  editingSale: Sale | undefined,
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
  editingSale: Sale | undefined,
): number {
  if (selectedVariant) {
    const restored = editingSale?.variantId === selectedVariant.id ? editingSale.quantity : 0;
    return selectedVariant.stock + restored;
  }
  if (!product) return 0;
  const restored = editingSale?.productId === product.id ? editingSale.quantity : 0;
  return product.stock + restored;
}

export function SalesScreen() {
  const {
    products,
    sales,
    addSale,
    updateSale,
    deleteSale,
    isDark,
    isRefreshing,
    refreshCurrentStore,
    isStoreDataReady,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [payment, setPayment] = useState("Pix");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [editingSaleId, setEditingSaleId] = useState<string>();
  const [detailSaleId, setDetailSaleId] = useState<string>();
  // Identifica esta tentativa de venda: se o toque/retry repetir, o
  // banco reconhece e não duplica venda, estoque nem receita.
  const saleRequestId = useRef(createRequestId());

  const categories = useMemo(
    () => ["Todas", ...Array.from(new Set(products.map((product) => product.category)))],
    [products],
  );
  const filteredProducts = useMemo(() => {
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
  }, [products, query, category]);

  const editingSale = sales.find((sale) => sale.id === editingSaleId);
  const product =
    products.find((item) => item.id === productId) ??
    products.find((item) => item.stock > 0) ??
    products[0];
  const hasVariants = (product?.variants.length ?? 0) > 0;
  const selectedVariant = pickVariant(product, variantId, editingSale);
  const availableStock = computeAvailableStock(product, selectedVariant, editingSale);
  const total = (product?.price ?? 0) * quantity;
  const canSave =
    Boolean(product) &&
    (!hasVariants || Boolean(selectedVariant)) &&
    quantity >= 1 &&
    quantity <= availableStock &&
    total > 0;

  const refresh = async () => {
    try {
      await refreshCurrentStore();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : "Não foi possível atualizar as vendas.");
    }
  };

  const cancelEditing = () => {
    setEditingSaleId(undefined);
    setQuantity(1);
    setPayment("Pix");
  };

  const save = async () => {
    if (!product || !canSave) {
      notifyWarning(
        hasVariants && !selectedVariant
          ? "Selecione o tamanho vendido."
          : "Selecione um produto com estoque e confira a quantidade.",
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
      clientRequestId: saleRequestId.current,
    };
    try {
      if (editingSaleId) {
        await updateSale(editingSaleId, sale);
        notifySuccess("Venda atualizada: estoque e financeiro ajustados.");
        setEditingSaleId(undefined);
      } else {
        await addSale(sale);
        notifySuccess(`Venda registrada: ${money(total)} no financeiro.`);
      }
      saleRequestId.current = createRequestId();
      setQuantity(1);
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingSaleId
            ? "Não foi possível atualizar a venda."
            : "Não foi possível registrar a venda.",
        ),
      );
    }
  };

  const startEditing = (saleId: string) => {
    const sale = sales.find((item) => item.id === saleId);
    if (!sale) return;
    setEditingSaleId(sale.id);
    setProductId(sale.productId);
    setVariantId(sale.variantId ?? undefined);
    setQuantity(sale.quantity);
    setPayment(PAYMENT_METHODS.includes(sale.payment) ? sale.payment : "Pix");
  };

  const confirmDelete = (saleId: string, productName: string) =>
    Alert.alert(
      "Excluir venda",
      `Excluir a venda de "${productName}"? O estoque será devolvido e o lançamento financeiro removido.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () =>
            void deleteSale(saleId)
              .then(() => notifySuccess("Venda excluída e estoque devolvido."))
              .catch((error) =>
                notifyError(
                  error instanceof Error ? error.message : "Não foi possível excluir a venda.",
                ),
              ),
        },
      ],
    );

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <SalesSkeleton isDark={isDark} />
      </Screen>
    );
  }

  const renderProduct = ({ item }: { item: Product }) => {
    const selected = product?.id === item.id;
    const isOut = item.stock === 0 && editingSale?.productId !== item.id;
    const isLow = !isOut && item.stock <= item.lowStockAt;
    const variantSummary = item.variants
      .map((variant) => `${variant.label}: ${variant.stock}`)
      .join(" · ");
    const details = [item.category, variantSummary || null, item.color].filter(Boolean).join(" · ");
    const selectedBackground = colors.selectedSurface;
    let stockColor: string = colors.success;
    if (isOut) stockColor = colors.danger;
    else if (isLow) stockColor = colors.warning;
    // Esgotado só levemente atenuado: opacity 0.55 derrubava o
    // contraste do texto secundário para ~2,5:1 no tema claro.
    const rowOpacity = isOut ? 0.8 : 1;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${money(item.price)}, ${item.stock} disponíveis${isOut ? ", esgotado" : ""}`}
        accessibilityState={{ selected, disabled: isOut }}
        disabled={isOut}
        onPress={() => {
          setProductId(item.id);
          setVariantId(undefined);
          setQuantity(1);
        }}
        android_ripple={{ color: colors.selectedSurface }}
        className="mb-2 min-h-[64px] rounded-2xl border-2 p-3"
        style={{
          backgroundColor: selected ? selectedBackground : colors.surface,
          borderColor: selected ? colors.primaryText : colors.border,
          opacity: rowOpacity,
        }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <ProductThumbnail
            photos={item.photos}
            isDark={isDark}
            size={48}
            productName={item.name}
          />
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
  };

  return (
    <Screen>
      <FlatList
        data={filteredProducts}
        keyExtractor={(item) => item.id}
        renderItem={renderProduct}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingBottom: 16 }}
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
            <Title subtitle="Pesquise e toque em um produto para vender">
              {editingSaleId ? "Editar venda" : "Nova venda"}
            </Title>
            <View
              className="mb-3 min-h-[56px] flex-row items-center rounded-2xl border px-4"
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
            {/* ScrollView simples, não FlatList aninhada: lista virtualizada
                dentro de outra disputa o gesto e trava a rolagem vertical. */}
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
          sales.length > 0 ? (
            <Card className="mt-4">
              <Text
                accessibilityRole="header"
                className="mb-3 text-xl font-bold"
                style={{ color: colors.text }}
              >
                Histórico de vendas
              </Text>
              {sales.slice(0, 8).map((sale) => {
                const saleProduct = products.find((item) => item.id === sale.productId);
                const productName = saleProduct?.name ?? "Produto removido";
                return (
                  <Pressable
                    key={sale.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver detalhes da venda de ${productName}`}
                    onPress={() => setDetailSaleId(sale.id)}
                    android_ripple={{ color: colors.selectedSurface }}
                    className="mb-3 border-b pb-3"
                    style={{ borderColor: colors.border }}
                  >
                    <View className="flex-row items-start justify-between gap-3">
                      <View className="flex-1">
                        <Text className="text-base font-semibold" style={{ color: colors.text }}>
                          {productName}
                        </Text>
                        <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                          {new Date(sale.date).toLocaleDateString("pt-BR")} · {sale.quantity} un.
                          {sale.variantLabel ? ` · Tam. ${sale.variantLabel}` : ""} · {sale.payment}
                        </Text>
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
              })}
            </Card>
          ) : undefined
        }
      />

      <SaleDetailModal
        sale={sales.find((item) => item.id === detailSaleId)}
        product={products.find(
          (item) => item.id === sales.find((sale) => sale.id === detailSaleId)?.productId,
        )}
        isDark={isDark}
        onClose={() => setDetailSaleId(undefined)}
        onEdit={(sale) => {
          setDetailSaleId(undefined);
          startEditing(sale.id);
        }}
        onDelete={(sale) => {
          setDetailSaleId(undefined);
          confirmDelete(
            sale.id,
            products.find((item) => item.id === sale.productId)?.name ?? "Produto removido",
          );
        }}
      />

      {/* Resumo fixo da venda: sempre visível, sem precisar rolar até o fim da lista */}
      <View
        className="-mx-5 border-t px-5 pb-3 pt-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.border }}
      >
        {editingSaleId ? (
          <View className="mb-2 flex-row items-center justify-between">
            <Text className="text-base font-bold" style={{ color: colors.warning }}>
              Editando venda
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar edição da venda"
              onPress={cancelEditing}
              className="min-h-[44px] justify-center px-2"
            >
              <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
                Cancelar edição
              </Text>
            </Pressable>
          </View>
        ) : null}
        <Text numberOfLines={1} className="text-base font-semibold" style={{ color: colors.text }}>
          {product ? product.name : "Selecione um produto"}
          {product ? (
            <Text style={{ color: colors.muted }}> · {availableStock} disponíveis</Text>
          ) : null}
        </Text>
        {hasVariants && product ? (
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
        ) : null}
        <View className="mt-2 flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Diminuir quantidade"
              accessibilityState={{ disabled: quantity <= 1 }}
              disabled={quantity <= 1}
              onPress={() => setQuantity((current) => Math.max(1, current - 1))}
              className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
              style={{
                borderColor: colors.inputBorder,
                backgroundColor: colors.background,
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
              onPress={() => setQuantity((current) => Math.min(availableStock, current + 1))}
              className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
              style={{
                borderColor: colors.inputBorder,
                backgroundColor: colors.background,
                opacity: quantity >= availableStock ? 0.6 : 1,
              }}
            >
              <Plus color={colors.text} size={20} />
            </Pressable>
          </View>
          <Text
            accessibilityLabel={`Total da venda: ${money(total)}`}
            className="text-2xl font-bold"
            style={{ color: colors.primaryText }}
          >
            {money(total)}
          </Text>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-y-2">
          {PAYMENT_METHODS.map((method) => (
            <Chip
              key={method}
              label={method}
              selected={payment === method}
              onPress={() => setPayment(method)}
            />
          ))}
        </View>
        <View className="mt-3">
          <Button
            label={editingSaleId ? "Salvar edição" : "Registrar venda"}
            onPress={save}
            disabled={!canSave}
          />
        </View>
      </View>
    </Screen>
  );
}
