import { useState } from "react";
import { Modal, Share, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";

import { isNativeShareMissing, loadNativeShare } from "../lib/nativeShare";
import { buildProductShareMessage, isShareCancelled } from "../lib/shareProduct";
import { ensureCachedImage } from "../lib/imageCache";
import { notifyError, notifyWarning } from "../lib/toast";
import { useApp, type Product } from "../store/AppStore";
import { FREE_WHATSAPP_PHOTO_SHARES, isPro, sharesRemaining } from "../lib/plan";
import { LimitBar } from "./ProGate";
import { getThemeColors } from "../theme";
import { ActionButtonPair } from "./Button";
import { ToastViewport } from "./Toast";
import { ModalKeyboardContainer } from "./AppKeyboardAvoidingView";
import { dismissKeyboard, bottomInsetPadding } from "../lib/keyboard";

type Props = {
  product: Product;
  isDark: boolean;
  onClose: () => void;
};

/**
 * Editor da mensagem antes de enviar ao WhatsApp. O texto vem pronto
 * (nome, preço, tamanhos com estoque), mas é editável para promoção ou
 * época do ano. Com foto, a principal vai anexada; sem foto, só texto.
 * O contato é escolhido dentro do próprio WhatsApp.
 */
export function ShareProductModal({ product, isDark, onClose }: Readonly<Props>) {
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState(() => buildProductShareMessage(product));
  const [sharing, setSharing] = useState(false);
  const { currentStore, consumeWhatsappPhotoShare } = useApp();
  const remaining = sharesRemaining(
    currentStore?.plan,
    currentStore?.whatsappPhotoShareMonth,
    currentStore?.whatsappPhotoShareCount,
  );
  const cover = product.photos[0];
  let shareHint = "A foto principal do produto vai anexada.";
  if (!cover?.path) shareHint = "Este produto não tem foto, então só o texto será enviado.";
  else if (!isPro(currentStore?.plan) && remaining > 0) shareHint = "A foto vai anexada.";
  else if (!isPro(currentStore?.plan)) shareHint = "Limite do mês atingido: agora vai só o texto.";
  const coverUrl = cover?.url;

  async function coverFileUri(): Promise<string | undefined> {
    if (!cover?.path) return undefined;
    // Foto já no aparelho vai direto, sem rede; senão baixa uma vez
    // para o cache local e reaproveita nas próximas.
    const cached = await ensureCachedImage("product-photos", cover.path, coverUrl);
    if (cached) return cached;
    if (!coverUrl) return undefined;
    if (!FileSystem.cacheDirectory) throw new Error("pasta de cache indisponível");
    const fileUri = `${FileSystem.cacheDirectory}produto-compartilhar-${Date.now()}.jpg`;
    const result = await FileSystem.downloadAsync(coverUrl, fileUri);
    if (result.status !== 200) throw new Error(`download da foto respondeu ${result.status}`);
    return result.uri;
  }

  /** Reserva do Expo Go: só o texto, pela folha do sistema. */
  async function sendViaSystem(text: string) {
    const result = await Share.share({ message: text });
    if (result.action === Share.dismissedAction) return; // cancelou: sem aviso
    // Fecha ANTES de avisar: emitido com o modal aberto, o aviso nasce
    // no viewport de dentro dele, que desmonta no fechamento, e o da
    // tela de trás já perdeu parte do tempo atrás da janela nativa —
    // o aviso sumia antes de dar para ler.
    onClose();
    notifyWarning(
      "No Expo Go o envio direto ao WhatsApp com foto não está disponível; o texto foi compartilhado pela folha do sistema. No APK instalado, a foto vai anexada.",
    );
  }

  async function send() {
    const text = message.trim();
    if (!text || sharing) return;
    setSharing(true);
    try {
      // react-native-share é módulo nativo e não existe no Expo Go.
      // A detecção é ANTES de chamar (ver lib/nativeShare): o require
      // tardio sozinho não basta, porque o JS carrega e quem lança o
      // Invariant 'RNShare' could not be found é a chamada nativa.
      const nativeShare = loadNativeShare();
      if (!nativeShare) {
        await sendViaSystem(text);
        return;
      }
      let url: string | undefined;
      if (cover?.path && (isPro(currentStore?.plan) || remaining > 0)) {
        const left = await consumeWhatsappPhotoShare();
        if (left !== 0) url = await coverFileUri();
      }
      try {
        const result = await nativeShare.shareSingle({
          social: "whatsapp" as never,
          message: text,
          ...(url ? { url, type: "image/jpeg" } : {}),
        });
        if (!result.success) return; // cancelou no WhatsApp: sem aviso
        dismissKeyboard();
        dismissKeyboard();
        onClose();
      } catch (error) {
        // Defesa extra: se o nativo sumir mesmo após a detecção, cai
        // na reserva em vez de mostrar detalhe interno na tela.
        if (isNativeShareMissing(error)) {
          await sendViaSystem(text);
          return;
        }
        throw error;
      }
    } catch (error) {
      if (isShareCancelled(error)) return;
      console.warn("Falha ao compartilhar produto no WhatsApp:", error);
      // Mantém o editor aberto para o texto editado não se perder.
      // Detalhe técnico só no console; na tela, português claro.
      notifyError("Não foi possível abrir o WhatsApp. Verifique se ele está instalado.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        dismissKeyboard();
        onClose();
      }}
    >
      <ModalKeyboardContainer style={{ backgroundColor: colors.background }}>
        <View
          className="px-5"
          style={{
            flex: 1,
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: bottomInsetPadding(insets.bottom, 16) + 8,
          }}
        >
          <Text
            accessibilityRole="header"
            className="text-2xl font-bold"
            style={{ color: colors.text }}
          >
            Compartilhar no WhatsApp
          </Text>
          <Text className="mt-2 text-base" style={{ color: colors.muted }}>
            {shareHint}
          </Text>
          {!isPro(currentStore?.plan) && cover?.path ? (
            <View className="mt-3">
              <LimitBar
                used={FREE_WHATSAPP_PHOTO_SHARES - remaining}
                limit={FREE_WHATSAPP_PHOTO_SHARES}
                label="compartilhamentos com foto este mês"
              />
            </View>
          ) : null}
          <TextInput
            accessibilityLabel="Texto da mensagem"
            value={message}
            onChangeText={setMessage}
            multiline
            textAlignVertical="top"
            className="mt-4 min-h-[80px] flex-1 rounded-3xl border px-4 py-3 text-base"
            style={{
              color: colors.text,
              borderColor: colors.inputBorder,
              backgroundColor: colors.surface,
            }}
            placeholderTextColor={colors.placeholder}
          />
          <View className="mt-5">
            <ActionButtonPair
              primary={{
                label: "Enviar",
                accessibilityLabel: "Enviar no WhatsApp",
                onPress: () => void send(),
                loading: sharing,
                disabled: !message.trim(),
              }}
              secondary={{
                label: "Cancelar",
                onPress: () => {
                  dismissKeyboard();
                  onClose();
                },
                disabled: sharing,
              }}
            />
          </View>
        </View>
      </ModalKeyboardContainer>
      {/* Toast dentro do modal: sem ele, o erro ao abrir o WhatsApp
          aparece atrás desta janela e expira sem ser visto. */}
      <ToastViewport isDark={isDark} />
    </Modal>
  );
}
