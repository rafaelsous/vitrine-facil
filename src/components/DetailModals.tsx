import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dimensions, FlatList, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, ChevronRight, Minus, Plus, TriangleAlert, X } from "lucide-react-native";

import { formatMoneyInput, money, moneyInputValue, parseMoney } from "../lib/format";
import {
  RECEIVABLE_STATUS_LABEL,
  customerBalance,
  isFiado,
  paymentMethodLabel,
  receivableStatus,
  saleBalance,
  saleEditBlockedReason,
} from "../lib/receivables";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { customerStats, formatPhoneInput } from "../lib/customers";
import { saleItemsSummary } from "../lib/saleCart";
import { buildReceiptHtml, receiptFileName } from "../lib/receipt";
import { shareLabelPdf, shareReceiptPdf } from "../lib/shareExport";
import { buildLabelHtml, canDrawCode128, labelFileName, nextInternalBarcode } from "../lib/barcode";
import { Chip } from "./Chip";
import { Field } from "./Field";
import { formatDateBR } from "./DateField";
import {
  useApp,
  type Customer,
  type Product,
  type Sale,
  type SalePaymentResult,
} from "../store/AppStore";
import { getThemeColors } from "../theme";
import { ActionButtonPair, Button, offlineReason } from "./Button";
import { ProductThumbnail } from "./ProductThumbnail";
import { CachedImage } from "./CachedImage";
import { isPro } from "../lib/plan";
import { ProLockedButton, ProLockedRow, useProSheet } from "./ProGate";
import { ShareProductModal } from "./ShareProductModal";
import { ToastViewport } from "./Toast";
import { ModalKeyboardContainer } from "./AppKeyboardAvoidingView";
import { dismissKeyboard, bottomInsetPadding } from "../lib/keyboard";

type ShellProps = {
  visible: boolean;
  title: string;
  isDark: boolean;
  onClose: () => void;
  onEdit: () => void;
  editLabel: string;
  onDelete: () => void;
  deleteLabel: string;
  /** Incrementar rola o conteúdo até o fim (ex.: abrir formulário). */
  scrollToEndSignal?: number;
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
  scrollToEndSignal = 0,
  children,
}: Readonly<ShellProps>) {
  const colors = getThemeColors(isDark);
  const { isOnline } = useApp();
  const offline = isOnline === false;
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<{
    scrollTo: (options: { y: number; animated?: boolean }) => void;
    scrollToEnd: (options?: { animated?: boolean }) => void;
  }>(null);
  // Só rola para o fim quando o sinal MUDA depois da abertura. O
  // valor inicial (herdado de uma abertura anterior, ex.: formulário
  // de pagamento) não pode fazer o detalhe abrir rolado para o fim.
  const previousSignalRef = useRef(scrollToEndSignal);
  useEffect(() => {
    if (scrollToEndSignal !== previousSignalRef.current) {
      previousSignalRef.current = scrollToEndSignal;
      // Pequeno atraso para o formulário entrar na árvore antes de rolar.
      const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [scrollToEndSignal]);
  // Detalhe sempre abre no topo.
  useEffect(() => {
    if (visible) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [visible]);
  // Fechar/editar/excluir com teclado aberto: dismiss antes, senão o
  // foco volta para a busca da lista atrás e o teclado reabre.
  const handleClose = () => {
    dismissKeyboard();
    onClose();
  };
  const handleEdit = () => {
    dismissKeyboard();
    onEdit();
  };
  const handleDelete = () => {
    dismissKeyboard();
    onDelete();
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      {/* Altura explícita janela menos teclado: sem isso o teclado
          cobria o formulário de pagamento e o rodapé do modal. */}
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
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar detalhes"
            onPress={handleClose}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            <X color={colors.text} size={22} />
          </Pressable>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          ref={scrollRef as never}
          style={{ flex: 1, paddingHorizontal: 20 }}
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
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
          {/* Visível só o verbo (Editar/Excluir) para caber lado a
              lado; o nome completo vai no leitor de tela. */}
          <ActionButtonPair
            primary={{
              label: editLabel.split(" ")[0],
              accessibilityLabel: editLabel,
              onPress: handleEdit,
              // Editar/excluir são online-only (escopo offline v1):
              // desabilitados com motivo, em vez de abrir formulário
              // que só falha ao salvar.
              disabled: offline,
              disabledReason: offlineReason(offline),
            }}
            secondary={{
              label: deleteLabel.split(" ")[0],
              accessibilityLabel: deleteLabel,
              destructive: true,
              onPress: handleDelete,
              disabled: offline,
              disabledReason: offlineReason(offline),
            }}
          />
        </View>
      </ModalKeyboardContainer>
      {/* Toast dentro do modal: o da raiz fica atrás da janela nativa
          do Modal e o aviso (ex.: erro ao registrar pagamento) some. */}
      <ToastViewport isDark={isDark} />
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
  photos: { id: string; path: string; url?: string }[];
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
  const listRef = useRef<FlatList<{ id: string; path: string; url?: string }>>(null);
  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(photos.length - 1, next));
    setIndex(clamped);
    listRef.current?.scrollToIndex({ index: clamped, animated: true });
  };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000000" }}>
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
              <CachedImage
                bucket="product-photos"
                path={item.path}
                remoteUrl={item.url}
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

/** Código de barras e etiqueta própria no detalhe do produto. */
function ProductBarcodeSection({
  product,
  isDark,
}: Readonly<{ product: Product; isDark: boolean }>) {
  const colors = getThemeColors(isDark);
  const { products, currentStore, updateProduct, isOnline } = useApp();
  const offline = isOnline === false;
  const [labelQuantity, setLabelQuantity] = useState(12);
  const [labelBusy, setLabelBusy] = useState(false);
  const proSheet = useProSheet();
  if (!isPro(currentStore?.plan))
    return (
      <>
        <ProLockedRow
          title="Código de barras e etiqueta"
          feature={{
            title: "Código de barras e etiqueta",
            phrase: "Leia, gere código interno e imprima etiquetas.",
          }}
          onPress={proSheet.showPro}
        />
        {proSheet.element}
      </>
    );

  const generateInternalCode = async () => {
    const code = nextInternalBarcode(products);
    setLabelBusy(true);
    try {
      const warning = await updateProduct(product.id, {
        name: product.name,
        category: product.category,
        price: product.price,
        cost: product.cost,
        stock: product.stock,
        lowStockAt: product.lowStockAt,
        size: null,
        color: product.color ?? null,
        variants: product.variants,
        barcode: code,
        visibleInCatalog: product.visibleInCatalog,
      });
      if (warning) notifyWarning(warning);
      else notifySuccess(`Código interno ${code} gerado. Imprima a etiqueta e cole na peça.`);
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível gerar o código interno."));
    } finally {
      setLabelBusy(false);
    }
  };

  const printLabel = async (code: string, variantLabel?: string) => {
    if (!canDrawCode128(code)) {
      notifyError(
        "Este código tem caracteres que a etiqueta não desenha. Gere um código interno para etiquetar a peça.",
      );
      return;
    }
    setLabelBusy(true);
    try {
      await shareLabelPdf(
        buildLabelHtml({
          storeName: currentStore?.name ?? "Minha loja",
          productName: product.name,
          variantLabel,
          price: product.price,
          barcode: code,
          quantity: labelQuantity,
        }),
        labelFileName(product.name, code),
      );
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível gerar a etiqueta em PDF."));
    } finally {
      setLabelBusy(false);
    }
  };

  return (
    <>
      <InfoRow
        label="Código de barras"
        value={product.barcode ?? "Não informado"}
        isDark={isDark}
      />
      {product.variants
        .filter((variant) => variant.barcode)
        .map((variant) => (
          <InfoRow
            key={`code-${variant.id}`}
            label={`Código do tamanho ${variant.label}`}
            value={variant.barcode as string}
            isDark={isDark}
          />
        ))}
      <View className="my-4">
        <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
          Etiqueta com código de barras
        </Text>
        <View className="mb-3 flex-row items-center gap-3">
          <Text className="flex-1 text-base" style={{ color: colors.muted }}>
            Quantidade de etiquetas na folha
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Diminuir quantidade de etiquetas"
            disabled={labelQuantity <= 1}
            onPress={() => setLabelQuantity((current) => Math.max(1, current - 1))}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, opacity: labelQuantity <= 1 ? 0.45 : 1 }}
          >
            <Minus color={colors.text} size={20} />
          </Pressable>
          <Text
            accessibilityLabel={`Quantidade de etiquetas: ${labelQuantity}`}
            className="min-w-[40px] text-center text-lg font-bold"
            style={{ color: colors.text }}
          >
            {labelQuantity}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Aumentar quantidade de etiquetas"
            disabled={labelQuantity >= 96}
            onPress={() => setLabelQuantity((current) => Math.min(96, current + 1))}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, opacity: labelQuantity >= 96 ? 0.45 : 1 }}
          >
            <Plus color={colors.text} size={20} />
          </Pressable>
        </View>
        {product.barcode ? (
          <Button
            label="Imprimir etiqueta"
            accessibilityLabel={`Imprimir etiqueta de ${product.name}`}
            secondary
            disabled={labelBusy}
            loading={labelBusy}
            onPress={() => void printLabel(product.barcode as string)}
          />
        ) : (
          <Button
            label="Gerar código interno"
            accessibilityLabel={`Gerar código interno de ${product.name}`}
            secondary
            disabled={labelBusy || offline}
            disabledReason={offlineReason(offline)}
            loading={labelBusy}
            onPress={() => void generateInternalCode()}
          />
        )}
        {product.variants
          .filter((variant) => variant.barcode)
          .map((variant) => (
            <View key={`label-${variant.id}`} className="mt-3">
              <Button
                label={`Etiqueta do tamanho ${variant.label}`}
                accessibilityLabel={`Imprimir etiqueta do tamanho ${variant.label} de ${product.name}`}
                secondary
                disabled={labelBusy}
                onPress={() => void printLabel(variant.barcode as string, variant.label)}
              />
            </View>
          ))}
      </View>
    </>
  );
}

export function ProductDetailModal({
  product,
  isDark,
  onClose,
  onEdit,
  onDelete,
}: Readonly<ProductDetailProps>) {
  const colors = getThemeColors(isDark);
  const [viewerIndex, setViewerIndex] = useState<number>();
  const [shareOpen, setShareOpen] = useState(false);
  if (!product) return null;
  const visiblePhotos = product.photos.filter((photo) => photo.path);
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
              <CachedImage
                bucket="product-photos"
                path={photo.path}
                remoteUrl={photo.url}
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
      <View className="my-3">
        <Button
          label="Compartilhar no WhatsApp"
          accessibilityLabel={`Compartilhar ${product.name} no WhatsApp`}
          onPress={() => setShareOpen(true)}
        />
      </View>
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
      {shareOpen && (
        <ShareProductModal
          key={product.id}
          product={product}
          isDark={isDark}
          onClose={() => setShareOpen(false)}
        />
      )}
      <ProductBarcodeSection product={product} isDark={isDark} />
      <InfoRow
        label="Catálogo por link"
        value={product.visibleInCatalog === false ? "Oculto" : "Mostrando"}
        isDark={isDark}
      />
      <InfoRow
        label="Fotos"
        value={product.photos.length === 1 ? "1 foto" : `${product.photos.length} fotos`}
        isDark={isDark}
      />
    </DetailShell>
  );
}

type SalePaymentFormProps = {
  balance: number;
  isDark: boolean;
  onCancel: () => void;
  onSubmit: (amount: number, method: string) => Promise<void>;
};

/** Formulário de pagamento (parcial ou total) de uma venda a prazo em aberto. */
function SalePaymentForm({ balance, isDark, onCancel, onSubmit }: Readonly<SalePaymentFormProps>) {
  const colors = getThemeColors(isDark);
  const [amount, setAmount] = useState(moneyInputValue(balance));
  const [method, setMethod] = useState("Pix");
  const [error, setError] = useState<string>();

  const submit = async () => {
    const parsed = parseMoney(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }
    if (parsed > balance) {
      setError(`O pagamento não pode passar do saldo de ${money(balance)}.`);
      return;
    }
    await onSubmit(parsed, method);
  };

  return (
    <View
      className="mt-5 rounded-2xl border p-4"
      style={{ borderColor: colors.border, backgroundColor: colors.surface }}
    >
      <Text className="mb-3 text-base font-bold" style={{ color: colors.text }}>
        Registrar pagamento
      </Text>
      <Field
        label="Valor recebido (R$)"
        value={amount}
        onChangeText={(value) => {
          setAmount(formatMoneyInput(value));
          setError(undefined);
        }}
        keyboardType="decimal-pad"
        placeholder="Ex.: 50,00"
        required
        error={error}
        helperText={`Saldo a receber: ${money(balance)}. Pode ser parcial.`}
      />
      <View className="mb-4 flex-row flex-wrap gap-y-2">
        {PAYMENT_METHODS.map((item) => (
          <Chip
            key={item}
            label={item}
            selected={method === item}
            onPress={() => setMethod(item)}
          />
        ))}
      </View>
      <ActionButtonPair
        primary={{
          label: "Confirmar",
          accessibilityLabel: "Confirmar pagamento",
          onPress: () => void submit(),
        }}
        secondary={{ label: "Cancelar", onPress: onCancel }}
      />
    </View>
  );
}

type FiadoSectionProps = {
  sale: Sale;
  isDark: boolean;
  paymentOpen: boolean;
  onOpenPayment: () => void;
  onCancelPayment: () => void;
  onSubmitPayment: (amount: number, method: string) => Promise<void>;
};

/** Bloco da venda a prazo nos detalhes: vencimento, saldo, pagamentos e registro. */
function FiadoSection({
  sale,
  isDark,
  paymentOpen,
  onOpenPayment,
  onCancelPayment,
  onSubmitPayment,
}: Readonly<FiadoSectionProps>) {
  const colors = getThemeColors(isDark);
  const balance = saleBalance(sale);
  const status = receivableStatus(sale);
  const pendingPayments = sale.payments.filter((payment) => payment.pending);
  let statusColor: string = colors.warning;
  if (status === "vencido") statusColor = colors.danger;
  else if (status === "pago") statusColor = colors.success;
  return (
    <>
      <InfoRow
        label="Vencimento"
        value={sale.dueDate ? formatDateBR(new Date(`${sale.dueDate}T00:00:00`)) : "Não informado"}
        isDark={isDark}
      />
      <InfoRow label="Já pago" value={money(sale.amountPaid)} isDark={isDark} />
      <InfoRow label="Saldo a receber" value={money(balance)} isDark={isDark} strong />
      <View className="flex-row items-center gap-2 py-3">
        <Text className="text-base" style={{ color: colors.muted }}>
          Situação:
        </Text>
        <Text className="text-base font-bold" style={{ color: statusColor }}>
          {RECEIVABLE_STATUS_LABEL[status]}
        </Text>
      </View>
      {pendingPayments.length > 0 ? (
        <Text
          testID="sale-pending-payment"
          accessibilityLiveRegion="polite"
          className="mb-2 text-sm font-semibold"
          style={{ color: colors.warning }}
        >
          {pendingPayments.length === 1
            ? "Pagamento pendente de sincronização — guardado no aparelho, será enviado automaticamente."
            : `${pendingPayments.length} pagamentos pendentes de sincronização — guardados no aparelho, serão enviados automaticamente.`}
        </Text>
      ) : null}
      {sale.payments.length > 0 ? (
        <View className="mt-2">
          <Text className="mb-2 text-base font-bold" style={{ color: colors.text }}>
            Pagamentos registrados
          </Text>
          {sale.payments.map((payment) => (
            <View
              key={payment.id}
              className="flex-row items-center justify-between gap-3 border-b py-2"
              style={{ borderColor: colors.border }}
            >
              <View className="flex-1">
                <Text className="text-base" style={{ color: colors.muted }}>
                  {new Date(payment.paidAt).toLocaleDateString("pt-BR")} · {payment.method}
                </Text>
                {payment.pending ? (
                  <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
                    Pendente de sincronização
                  </Text>
                ) : null}
              </View>
              <Text className="text-base font-semibold" style={{ color: colors.success }}>
                {money(payment.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {balance > 0 && !paymentOpen ? (
        <View className="mt-5">
          <Button label="Registrar pagamento" onPress={onOpenPayment} />
        </View>
      ) : null}
      {balance > 0 && paymentOpen ? (
        <SalePaymentForm
          balance={balance}
          isDark={isDark}
          onCancel={onCancelPayment}
          onSubmit={onSubmitPayment}
        />
      ) : null}
      <Text className="mt-4 text-base" style={{ color: colors.muted }}>
        Na venda a prazo, a receita entra no Financeiro a cada pagamento registrado. Editar ou
        excluir a venda ajusta estoque e financeiro automaticamente; venda com pagamentos
        registrados não pode ser editada.
      </Text>
    </>
  );
}

type SaleDetailProps = {
  sale?: Sale;
  /** Primeiro produto da venda (foto de capa do detalhe). */
  product?: Product;
  /** Catálogo para nomear todos os itens da venda. */
  products?: Product[];
  customer?: Customer;
  /** Nome da loja ativa, para o cabeçalho do recibo em PDF. */
  storeName?: string;
  isDark: boolean;
  onClose: () => void;
  onEdit: (sale: Sale) => void;
  onDelete: (sale: Sale) => void;
  onRegisterPayment: (saleId: string, amount: number, method: string) => Promise<SalePaymentResult>;
};

const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão"];

export function SaleDetailModal({
  sale,
  product,
  products,
  customer,
  storeName,
  isDark,
  onClose,
  onEdit,
  onDelete,
  onRegisterPayment,
}: Readonly<SaleDetailProps>) {
  const colors = getThemeColors(isDark);
  const { currentStore } = useApp();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [scrollToEndSignal, setScrollToEndSignal] = useState(0);
  // Aviso persistente na tela (além do toast), para o motivo de não
  // poder editar nunca depender só do toast sobre o modal.
  const [editFeedback, setEditFeedback] = useState<string | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptFeedback, setReceiptFeedback] = useState<string | null>(null);
  const proSheet = useProSheet();
  // Cada abertura recomeça limpa: formulário de pagamento fechado,
  // sem avisos da abertura anterior e sem sinal de rolar para o fim
  // (o componente continua montado com sale=undefined entre aberturas,
  // então sem este reset o estado vazava para a próxima abertura).
  const openKey = sale?.id ?? "fechado";
  const [previousOpenKey, setPreviousOpenKey] = useState("fechado");
  if (openKey !== previousOpenKey) {
    setPreviousOpenKey(openKey);
    setPaymentOpen(false);
    setScrollToEndSignal(0);
    setEditFeedback(null);
    setReceiptBusy(false);
    setReceiptFeedback(null);
  }
  if (!sale) return null;
  const productName = product?.name ?? "Produto removido";
  const itemName = (productId: string) =>
    products?.find((item) => item.id === productId)?.name ??
    (productId === product?.id ? productName : "Produto removido");
  const date = new Date(sale.date);
  const fiado = isFiado(sale);

  const submitPayment = async (amount: number, method: string) => {
    try {
      const { remaining, pending } = await onRegisterPayment(sale.id, amount, method);
      dismissKeyboard();
      setPaymentOpen(false);
      if (pending) {
        // Offline: avisa que ficou na fila (como na venda) e mantém o
        // detalhe aberto para o selo no histórico ficar visível —
        // inclusive quando quita, em vez de fechar como no online.
        notifySuccess(
          remaining > 0
            ? `Pagamento registrado sem conexão: será enviado quando houver internet. Ainda faltam ${money(remaining)}.`
            : "Pagamento registrado sem conexão: será enviado quando houver internet. Venda a prazo quitada.",
        );
        setScrollToEndSignal((signal) => signal + 1);
      } else if (remaining > 0) {
        notifySuccess(`Pagamento registrado. Ainda faltam ${money(remaining)}.`);
      } else {
        notifySuccess("Venda a prazo quitada. Pagamento registrado no Financeiro.");
        onClose();
      }
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível registrar o pagamento."));
    }
  };

  const shareReceipt = async () => {
    if (receiptBusy) return;
    setReceiptBusy(true);
    setReceiptFeedback(null);
    try {
      const html = buildReceiptHtml({
        storeName: storeName?.trim() ? storeName : "Vitrine Fácil",
        customerName: customer?.name,
        customerPhone: customer?.phone ? formatPhoneInput(customer.phone) : null,
        sale,
        items: sale.items.map((item) => ({
          name: itemName(item.productId),
          variantLabel: item.variantLabel,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })),
      });
      await shareReceiptPdf(html, receiptFileName(storeName ?? "loja", sale.date));
    } catch (error) {
      const message = errorMessage(error, "Não foi possível gerar o recibo em PDF.");
      setReceiptFeedback(message);
      setScrollToEndSignal((signal) => signal + 1);
      notifyError(message);
    } finally {
      setReceiptBusy(false);
    }
  };

  return (
    <DetailShell
      visible
      title="Detalhes da venda"
      isDark={isDark}
      onClose={onClose}
      editLabel="Editar venda"
      onEdit={() => {
        const blockedReason = saleEditBlockedReason(sale);
        if (blockedReason) {
          setEditFeedback(blockedReason);
          setScrollToEndSignal((signal) => signal + 1);
          notifyWarning(blockedReason);
          return;
        }
        onEdit(sale);
      }}
      deleteLabel="Excluir venda"
      onDelete={() => onDelete(sale)}
      scrollToEndSignal={scrollToEndSignal}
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
            {saleItemsSummary(productName, sale.items.length)}
          </Text>
          <Text className="mt-1 text-base" style={{ color: colors.muted }}>
            {sale.quantity} un. no total
          </Text>
        </View>
      </View>
      <Text className="mb-2 text-base font-bold" style={{ color: colors.text }}>
        Itens da venda
      </Text>
      {sale.items.map((item, index) => (
        <View
          key={`${item.productId}:${item.variantId ?? ""}:${index}`}
          className="flex-row items-center justify-between gap-4 border-b py-3"
          style={{ borderColor: colors.border }}
        >
          <View className="flex-1">
            <Text className="text-base font-semibold" style={{ color: colors.text }}>
              {itemName(item.productId)}
              {item.variantLabel ? ` · Tam. ${item.variantLabel}` : ""}
            </Text>
            <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
              {item.quantity} un. × {money(item.unitPrice)}
            </Text>
          </View>
          <Text className="text-base font-bold" style={{ color: colors.text }}>
            {money(item.total)}
          </Text>
        </View>
      ))}
      {sale.pending ? (
        <Text className="mb-2 text-sm font-semibold" style={{ color: colors.warning }}>
          Pendente de sincronização — guardada no aparelho, será enviada automaticamente.
        </Text>
      ) : null}
      <InfoRow label="Data" value={date.toLocaleDateString("pt-BR")} isDark={isDark} />
      <InfoRow
        label="Hora"
        value={date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
        isDark={isDark}
      />
      <InfoRow
        label="Forma de pagamento"
        value={paymentMethodLabel(sale.payment)}
        isDark={isDark}
      />
      <InfoRow label="Total da venda" value={money(sale.total)} isDark={isDark} strong />
      <InfoRow label="Cliente" value={customer ? customer.name : "Sem cliente"} isDark={isDark} />
      {customer?.phone ? (
        <InfoRow
          label="Telefone / WhatsApp"
          value={formatPhoneInput(customer.phone)}
          isDark={isDark}
        />
      ) : null}
      {fiado ? (
        <FiadoSection
          sale={sale}
          isDark={isDark}
          paymentOpen={paymentOpen}
          onOpenPayment={() => {
            if (sale.pendingSync ?? sale.pending) {
              setEditFeedback(
                "Esta venda ainda está pendente de sincronização. Assim que ela enviar, você registra o pagamento.",
              );
              setScrollToEndSignal((signal) => signal + 1);
              return;
            }
            setPaymentOpen(true);
            setScrollToEndSignal((signal) => signal + 1);
          }}
          onCancelPayment={() => {
            dismissKeyboard();
            setPaymentOpen(false);
          }}
          onSubmitPayment={submitPayment}
        />
      ) : (
        <Text className="mt-4 text-base" style={{ color: colors.muted }}>
          Esta venda lançou uma receita de {money(sale.total)} no Financeiro e baixou{" "}
          {sale.quantity} un. do estoque. Editar ou excluir a venda ajusta os dois automaticamente.
        </Text>
      )}
      <View className="mt-5">
        {isPro(currentStore?.plan) ? (
          <Button
            label="Compartilhar recibo em PDF"
            secondary
            loading={receiptBusy}
            onPress={() => void shareReceipt()}
          />
        ) : (
          <ProLockedButton
            label="Compartilhar recibo em PDF"
            feature={{
              title: "Recibo em PDF",
              phrase: "Envie o recibo da venda em PDF pelo WhatsApp.",
            }}
            onPress={proSheet.showPro}
          />
        )}
        {proSheet.element}
      </View>
      {receiptFeedback ? (
        <View
          testID="sale-receipt-feedback"
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          className="mt-4 flex-row items-start gap-2 rounded-2xl border px-4 py-3"
          style={{ backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }}
        >
          <TriangleAlert color={colors.warning} size={22} />
          <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
            {receiptFeedback}
          </Text>
        </View>
      ) : null}
      {editFeedback ? (
        <View
          testID="sale-edit-feedback"
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          className="mt-4 flex-row items-start gap-2 rounded-2xl border px-4 py-3"
          style={{ backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }}
        >
          <TriangleAlert color={colors.warning} size={22} />
          <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
            {editFeedback}
          </Text>
        </View>
      ) : null}
    </DetailShell>
  );
}

type CustomerDetailProps = {
  customer: Customer | null;
  sales: Sale[];
  products: Product[];
  isDark: boolean;
  onClose: () => void;
  onEdit: (customer: Customer) => void;
  onDelete: (customer: Customer) => void;
};

/**
 * Detalhes do cliente, no mesmo formato de produto e venda: a lista
 * fica para consultar, e editar/excluir vivem aqui, com o contexto do
 * histórico e das vendas a prazo em aberto.
 */
export function CustomerDetailModal({
  customer,
  sales,
  products,
  isDark,
  onClose,
  onEdit,
  onDelete,
}: Readonly<CustomerDetailProps>) {
  const colors = getThemeColors(isDark);
  if (!customer) return null;
  const balance = customerBalance(sales, customer.id);
  const stats = customerStats(sales, products, customer.id);
  const ownSales = sales
    .filter((sale) => sale.customerId === customer.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const productName = (sale: Sale) => {
    const firstName =
      products.find((product) => product.id === sale.items[0]?.productId)?.name ??
      "Produto removido";
    return saleItemsSummary(firstName, sale.items.length);
  };

  return (
    <DetailShell
      visible
      title="Detalhes do cliente"
      isDark={isDark}
      onClose={onClose}
      editLabel="Editar cliente"
      onEdit={() => onEdit(customer)}
      deleteLabel="Excluir cliente"
      onDelete={() => onDelete(customer)}
    >
      <Text className="py-4 text-2xl font-bold" style={{ color: colors.text }}>
        {customer.name}
      </Text>
      {balance > 0 ? (
        <View
          className="mb-2 flex-row items-center gap-2 rounded-2xl border p-4"
          style={{ borderColor: colors.warning, backgroundColor: colors.selectedSurface }}
        >
          <TriangleAlert color={colors.warning} size={20} />
          <Text className="flex-1 text-base font-semibold" style={{ color: colors.warning }}>
            Tem {money(balance)} a receber a prazo.
          </Text>
        </View>
      ) : null}
      <InfoRow
        label="Telefone / WhatsApp"
        value={customer.phone ? formatPhoneInput(customer.phone) : "Não informado"}
        isDark={isDark}
      />
      {customer.notes ? (
        <InfoRow label="Observações" value={customer.notes} isDark={isDark} />
      ) : null}
      <InfoRow
        label="Compras registradas"
        value={`${stats.purchaseCount} ${stats.purchaseCount === 1 ? "compra" : "compras"}`}
        isDark={isDark}
      />
      <InfoRow label="Total comprado" value={money(stats.totalPurchased)} isDark={isDark} strong />
      {stats.topCategory ? (
        <InfoRow label="Categoria que mais compra" value={stats.topCategory} isDark={isDark} />
      ) : null}
      <InfoRow label="Saldo a receber" value={money(balance)} isDark={isDark} strong />

      <Text className="mb-2 mt-6 text-lg font-bold" style={{ color: colors.text }}>
        Últimas compras
      </Text>
      {ownSales.length === 0 ? (
        <Text className="text-base" style={{ color: colors.muted }}>
          Nenhuma compra registrada ainda. As vendas vinculadas a este cliente aparecem aqui.
        </Text>
      ) : (
        ownSales.slice(0, 10).map((sale) => (
          <View
            key={sale.id}
            className="flex-row items-center justify-between gap-4 border-b py-3"
            style={{ borderColor: colors.border }}
          >
            <View className="flex-1">
              <Text className="text-base font-semibold" style={{ color: colors.text }}>
                {productName(sale)}
                {sale.items.length === 1 && sale.variantLabel ? ` · Tam. ${sale.variantLabel}` : ""}
              </Text>
              <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                {new Date(sale.date).toLocaleDateString("pt-BR")} ·{" "}
                {paymentMethodLabel(sale.payment)}
                {isFiado(sale) && saleBalance(sale) > 0
                  ? ` · faltam ${money(saleBalance(sale))}`
                  : ""}
              </Text>
            </View>
            <Text className="text-base font-bold" style={{ color: colors.text }}>
              {money(sale.total)}
            </Text>
          </View>
        ))
      )}
      {ownSales.length > 10 ? (
        <Text className="mt-3 text-sm" style={{ color: colors.muted }}>
          Mostrando as 10 compras mais recentes de {ownSales.length}. O histórico completo fica na
          aba Vendas.
        </Text>
      ) : null}
    </DetailShell>
  );
}
