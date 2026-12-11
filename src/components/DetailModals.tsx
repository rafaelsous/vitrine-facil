import { useRef, useState, type ReactNode } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { ChevronLeft, ChevronRight, TriangleAlert, X } from "lucide-react-native";

import { money } from "../lib/format";
import type { Product, Sale } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { ActionLink } from "./ActionLink";
import { Button } from "./Button";
import { ProductThumbnail } from "./ProductThumbnail";

type ShellProps = {
  visible: boolean;
  title: string;
  isDark: boolean;
  onClose: () => void;
  onEdit: () => void;
  editLabel: string;
  onDelete: () => void;
  deleteLabel: string;
  children: ReactNode;
};

/**
 * Tela de detalhes em modal de tela cheia. As ações de editar/excluir
 * vivem aqui (e não nas listas): a lista fica para consultar/selecionar,
 * e a ação destrutiva só aparece com o contexto completo do item.
 */
function DetailShell({
  visible,
  title,
  isDark,
  onClose,
  onEdit,
  editLabel,
  onDelete,
  deleteLabel,
  children,
}: Readonly<ShellProps>) {
  const colors = getThemeColors(isDark);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1" style={{ backgroundColor: colors.background }}>
        <View className="flex-row items-center justify-between px-5 pb-2 pt-14">
          <Text
            accessibilityRole="header"
            className="flex-1 text-2xl font-bold"
            style={{ color: colors.text }}
          >
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar detalhes"
            onPress={onClose}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            <X color={colors.text} size={22} />
          </Pressable>
        </View>
        <ScrollView
          className="flex-1 px-5"
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        <View
          className="border-t px-5 pb-8 pt-4"
          style={{ borderColor: colors.border, backgroundColor: colors.surface }}
        >
          <Button label={editLabel} onPress={onEdit} />
          <View className="mt-1 items-center">
            <ActionLink
              label={deleteLabel}
              accessibilityLabel={deleteLabel}
              tone="danger"
              onPress={onDelete}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function InfoRow({
  label,
  value,
  isDark,
  strong,
}: Readonly<{ label: string; value: string; isDark: boolean; strong?: boolean }>) {
  const colors = getThemeColors(isDark);
  return (
    <View
      className="flex-row items-center justify-between gap-4 border-b py-3"
      style={{ borderColor: colors.border }}
    >
      <Text className="text-base" style={{ color: colors.muted }}>
        {label}
      </Text>
      <Text
        className={strong ? "text-lg font-bold" : "text-base font-semibold"}
        style={{ color: colors.text }}
      >
        {value}
      </Text>
    </View>
  );
}

type PhotoViewerProps = {
  photos: { id: string; url?: string }[];
  initialIndex: number;
  productName: string;
  onClose: () => void;
};

/**
 * Visualizador de fotos em tela cheia, como um carrossel: deslizar para
 * o lado ou usar as setas avança/retrocede, com contador "2 de 5".
 */
function PhotoViewer({ photos, initialIndex, productName, onClose }: Readonly<PhotoViewerProps>) {
  const width = Dimensions.get("window").width;
  const [index, setIndex] = useState(initialIndex);
  const listRef = useRef<FlatList<{ id: string; url?: string }>>(null);
  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(photos.length - 1, next));
    setIndex(clamped);
    listRef.current?.scrollToIndex({ index: clamped, animated: true });
  };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View className="flex-1" style={{ backgroundColor: "#000000" }}>
        <View className="flex-row items-center justify-between px-5 pb-2 pt-14">
          <Text className="text-base font-semibold" style={{ color: "#FFFFFF" }}>
            {index + 1} de {photos.length}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar visualizador de fotos"
            onPress={onClose}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full"
            style={{ backgroundColor: "rgba(255,255,255,0.16)" }}
          >
            <X color="#FFFFFF" size={24} />
          </Pressable>
        </View>
        <FlatList
          ref={listRef}
          data={photos}
          keyExtractor={(photo) => photo.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, itemIndex) => ({
            length: width,
            offset: width * itemIndex,
            index: itemIndex,
          })}
          onMomentumScrollEnd={(event) =>
            setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item, index: itemIndex }) => (
            <View style={{ width }} className="flex-1 items-center justify-center">
              <Image
                source={{ uri: item.url }}
                accessibilityLabel={`Foto ${itemIndex + 1} de ${productName} em tamanho maior`}
                style={{ width, height: "100%" }}
                resizeMode="contain"
              />
            </View>
          )}
        />
        <View className="flex-row items-center justify-between px-5 pb-10 pt-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Foto anterior"
            accessibilityState={{ disabled: index === 0 }}
            disabled={index === 0}
            onPress={() => goTo(index - 1)}
            className="min-h-[56px] min-w-[56px] items-center justify-center rounded-full"
            style={{
              backgroundColor: "rgba(255,255,255,0.16)",
              opacity: index === 0 ? 0.35 : 1,
            }}
          >
            <ChevronLeft color="#FFFFFF" size={28} />
          </Pressable>
          <View className="flex-row gap-2">
            {photos.map((photo, dotIndex) => (
              <View
                key={photo.id}
                style={{
                  width: dotIndex === index ? 22 : 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: dotIndex === index ? "#FFFFFF" : "rgba(255,255,255,0.4)",
                }}
              />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Próxima foto"
            accessibilityState={{ disabled: index === photos.length - 1 }}
            disabled={index === photos.length - 1}
            onPress={() => goTo(index + 1)}
            className="min-h-[56px] min-w-[56px] items-center justify-center rounded-full"
            style={{
              backgroundColor: "rgba(255,255,255,0.16)",
              opacity: index === photos.length - 1 ? 0.35 : 1,
            }}
          >
            <ChevronRight color="#FFFFFF" size={28} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type ProductDetailProps = {
  product?: Product;
  isDark: boolean;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
};

export function ProductDetailModal({
  product,
  isDark,
  onClose,
  onEdit,
  onDelete,
}: Readonly<ProductDetailProps>) {
  const colors = getThemeColors(isDark);
  const [viewerIndex, setViewerIndex] = useState<number>();
  if (!product) return null;
  const visiblePhotos = product.photos.filter((photo) => photo.url);
  const isOut = product.stock === 0;
  const isLow = !isOut && product.lowStockAt > 0 && product.stock <= product.lowStockAt;
  const margin =
    product.cost > 0 ? `${money(product.price - product.cost)} por unidade` : "Custo não informado";
  return (
    <DetailShell
      visible
      title={product.name}
      isDark={isDark}
      onClose={onClose}
      editLabel="Editar produto"
      onEdit={() => onEdit(product)}
      deleteLabel="Excluir produto"
      onDelete={() => onDelete(product)}
    >
      {product.photos.length > 0 ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 12, paddingVertical: 8 }}
        >
          {visiblePhotos.map((photo, index) => (
            <Pressable
              key={photo.id}
              accessibilityRole="button"
              accessibilityLabel={`Abrir foto ${index + 1} de ${product.name} em tamanho maior`}
              onPress={() => setViewerIndex(index)}
            >
              <Image
                source={{ uri: photo.url }}
                style={{ width: 280, height: 280, borderRadius: 20 }}
                resizeMode="cover"
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View className="items-center py-6">
          <ProductThumbnail photos={[]} isDark={isDark} size={120} productName={product.name} />
          <Text className="mt-3 text-base" style={{ color: colors.muted }}>
            Sem fotos. Edite o produto para adicionar.
          </Text>
        </View>
      )}
      {(isOut || isLow) && (
        <View
          className="mb-2 flex-row items-center gap-2 rounded-2xl border px-4 py-3"
          style={{
            borderColor: isOut ? colors.danger : colors.warning,
            backgroundColor: colors.surface,
          }}
        >
          <TriangleAlert color={isOut ? colors.danger : colors.warning} size={20} />
          <Text
            className="text-base font-semibold"
            style={{ color: isOut ? colors.danger : colors.warning }}
          >
            {isOut ? "Produto esgotado" : "Estoque baixo"}
          </Text>
        </View>
      )}
      <InfoRow label="Categoria" value={product.category} isDark={isDark} />
      {product.color ? <InfoRow label="Cor" value={product.color} isDark={isDark} /> : null}
      <InfoRow label="Preço de venda" value={money(product.price)} isDark={isDark} strong />
      <InfoRow
        label="Custo"
        value={product.cost > 0 ? money(product.cost) : "Não informado"}
        isDark={isDark}
      />
      <InfoRow label="Margem" value={margin} isDark={isDark} />
      <InfoRow label="Estoque total" value={`${product.stock} un.`} isDark={isDark} strong />
      {product.variants.map((variant) => (
        <InfoRow
          key={variant.id}
          label={`Tamanho ${variant.label}`}
          value={`${variant.stock} un.`}
          isDark={isDark}
        />
      ))}
      <InfoRow
        label="Alerta de estoque baixo"
        value={product.lowStockAt > 0 ? `Ao restarem ${product.lowStockAt} un.` : "Desativado"}
        isDark={isDark}
      />
      {viewerIndex !== undefined && (
        <PhotoViewer
          photos={visiblePhotos}
          initialIndex={viewerIndex}
          productName={product.name}
          onClose={() => setViewerIndex(undefined)}
        />
      )}
      <InfoRow
        label="Fotos"
        value={product.photos.length === 1 ? "1 foto" : `${product.photos.length} fotos`}
        isDark={isDark}
      />
    </DetailShell>
  );
}

type SaleDetailProps = {
  sale?: Sale;
  product?: Product;
  isDark: boolean;
  onClose: () => void;
  onEdit: (sale: Sale) => void;
  onDelete: (sale: Sale) => void;
};

export function SaleDetailModal({
  sale,
  product,
  isDark,
  onClose,
  onEdit,
  onDelete,
}: Readonly<SaleDetailProps>) {
  const colors = getThemeColors(isDark);
  if (!sale) return null;
  const productName = product?.name ?? "Produto removido";
  const unitPrice = sale.quantity > 0 ? sale.total / sale.quantity : sale.total;
  const date = new Date(sale.date);
  return (
    <DetailShell
      visible
      title="Detalhes da venda"
      isDark={isDark}
      onClose={onClose}
      editLabel="Editar venda"
      onEdit={() => onEdit(sale)}
      deleteLabel="Excluir venda"
      onDelete={() => onDelete(sale)}
    >
      <View className="flex-row items-center gap-4 py-4">
        <ProductThumbnail
          photos={product?.photos ?? []}
          isDark={isDark}
          size={72}
          productName={productName}
        />
        <View className="flex-1">
          <Text className="text-xl font-bold" style={{ color: colors.text }}>
            {productName}
          </Text>
          <Text className="mt-1 text-base" style={{ color: colors.muted }}>
            {product ? product.category : "Produto não está mais no catálogo"}
            {sale.variantLabel ? ` · Tam. ${sale.variantLabel}` : ""}
          </Text>
        </View>
      </View>
      <InfoRow label="Data" value={date.toLocaleDateString("pt-BR")} isDark={isDark} />
      <InfoRow
        label="Hora"
        value={date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
        isDark={isDark}
      />
      {sale.variantLabel ? (
        <InfoRow label="Tamanho vendido" value={sale.variantLabel} isDark={isDark} />
      ) : null}
      <InfoRow label="Quantidade" value={`${sale.quantity} un.`} isDark={isDark} />
      <InfoRow label="Preço unitário" value={money(unitPrice)} isDark={isDark} />
      <InfoRow label="Forma de pagamento" value={sale.payment} isDark={isDark} />
      <InfoRow label="Total da venda" value={money(sale.total)} isDark={isDark} strong />
      <Text className="mt-4 text-base" style={{ color: colors.muted }}>
        Esta venda lançou uma receita de {money(sale.total)} no Financeiro e baixou {sale.quantity}{" "}
        un. do estoque. Editar ou excluir a venda ajusta os dois automaticamente.
      </Text>
    </DetailShell>
  );
}
