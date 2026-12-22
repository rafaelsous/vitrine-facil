import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Share, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";

import { buildProductShareMessage, isShareCancelled } from "../lib/shareProduct";
import { errorMessage, notifyError, notifyWarning } from "../lib/toast";
import type { Product } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { Button } from "./Button";
import { ToastViewport } from "./Toast";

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
  const coverUrl = product.photos.find((photo) => photo.url)?.url;

  async function downloadCover(url: string): Promise<string> {
    if (!FileSystem.cacheDirectory) throw new Error("pasta de cache indisponível");
    const fileUri = `${FileSystem.cacheDirectory}produto-compartilhar-${Date.now()}.jpg`;
    const result = await FileSystem.downloadAsync(url, fileUri);
    if (result.status !== 200) throw new Error(`download da foto respondeu ${result.status}`);
    return result.uri;
  }

  async function send() {
    const text = message.trim();
    if (!text || sharing) return;
    setSharing(true);
    try {
      // react-native-share é módulo nativo: não existe no Expo Go e o
      // import no topo derrubava o app inteiro na abertura (erro
      // 'RNShare' could not be found). Por isso o carregamento é tardio,
      // só ao enviar, com reserva para o compartilhamento do sistema.
      let shareSingle: typeof import("react-native-share").default.shareSingle | undefined;
      try {
        shareSingle = require("react-native-share").default.shareSingle;
      } catch {
        shareSingle = undefined;
      }
      if (!shareSingle) {
        // Expo Go: sem o módulo nativo, compartilha só o texto pela
        // folha do sistema (dá para escolher o WhatsApp nela). A foto
        // anexada só funciona no APK/build de desenvolvimento.
        const result = await Share.share({ message: text });
        if (result.action === Share.dismissedAction) return;
        notifyWarning(
          "No Expo Go o envio direto ao WhatsApp com foto não está disponível; o texto foi compartilhado pela folha do sistema. No APK instalado, a foto vai anexada.",
        );
        onClose();
        return;
      }
      const url = coverUrl ? await downloadCover(coverUrl) : undefined;
      const result = await shareSingle({
        social: "whatsapp" as never,
        message: text,
        ...(url ? { url, type: "image/jpeg" } : {}),
      });
      if (!result.success) return; // cancelou no WhatsApp: sem aviso
      onClose();
    } catch (error) {
      if (isShareCancelled(error)) return;
      // Mantém o editor aberto para o texto editado não se perder.
      notifyError(
        `Não foi possível abrir o WhatsApp. Verifique se ele está instalado. Motivo: ${errorMessage(error, "erro desconhecido")}`,
      );
    } finally {
      setSharing(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ backgroundColor: colors.background }}
      >
        <View
          className="flex-1 px-5"
          style={{
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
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
            {coverUrl
              ? "A foto principal do produto vai anexada. Você pode editar o texto antes de enviar e escolher o contato no WhatsApp."
              : "Este produto não tem foto, então só o texto será enviado. Você pode editá-lo antes de enviar e escolher o contato no WhatsApp."}
          </Text>
          <TextInput
            accessibilityLabel="Texto da mensagem"
            value={message}
            onChangeText={setMessage}
            multiline
            textAlignVertical="top"
            className="mt-4 min-h-[180px] rounded-3xl border px-4 py-3 text-base"
            style={{
              color: colors.text,
              borderColor: colors.inputBorder,
              backgroundColor: colors.surface,
            }}
            placeholderTextColor={colors.placeholder}
          />
          <View className="mt-5 gap-3">
            <Button
              label="Enviar no WhatsApp"
              onPress={() => void send()}
              loading={sharing}
              disabled={!message.trim()}
            />
            <Button label="Cancelar" secondary onPress={onClose} disabled={sharing} />
          </View>
        </View>
      </KeyboardAvoidingView>
      {/* Toast dentro do modal: sem ele, o erro ao abrir o WhatsApp
          aparece atrás desta janela e expira sem ser visto. */}
      <ToastViewport isDark={isDark} />
    </Modal>
  );
}
