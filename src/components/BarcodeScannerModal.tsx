import { useRef, useState } from "react";
import { Modal, Pressable, Text, View, Vibration } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeType } from "expo-camera";
import { Flashlight, FlashlightOff, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionButtonPair, Button, offlineReason } from "./Button";
import { useApp } from "../store/AppStore";
import { ToastViewport } from "./Toast";
import { normalizeBarcode } from "../lib/barcode";
import { bottomInsetPadding, dismissKeyboard } from "../lib/keyboard";
import { getThemeColors } from "../theme";

/** Formatos de produto + QR (menos formatos = leitura mais rápida). */
export const BARCODE_TYPES: BarcodeType[] = [
  "ean13",
  "ean8",
  "upc_a",
  "upc_e",
  "code128",
  "code39",
  "itf14",
  "qr",
];

/** Pausa entre leituras: o callback dispara a cada quadro da câmera. */
export const SCAN_COOLDOWN_MS = 1200;

export type ScanFeedback = { message: string; ok: boolean };

type Props = {
  visible: boolean;
  isDark: boolean;
  title: string;
  /** Contínuo (venda): câmera fica aberta adicionando itens. */
  continuous?: boolean;
  onClose: () => void;
  /**
   * Recebe o código lido (já normalizado). No modo simples, quem
   * chama fecha; no contínuo, devolve o retorno exibido sobre a
   * câmera ("Adicionado: ..." / "Sem estoque de ...").
   */
  onScanned: (code: string) => ScanFeedback | void;
  /** Código desconhecido na venda: saída para o cadastro rápido. */
  unknownCode?: string | null;
  onRegisterUnknown?: () => void;
  onDismissUnknown?: () => void;
};

function ScanFeedbackBanner({ feedback }: Readonly<{ feedback: ScanFeedback }>) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className="absolute left-5 right-5 rounded-2xl px-4 py-3"
      style={{ bottom: 24, backgroundColor: feedback.ok ? "#065F46" : "#B91C1C" }}
    >
      <Text className="text-center text-base font-bold" style={{ color: "#FFFFFF" }}>
        {feedback.message}
      </Text>
    </View>
  );
}

function UnknownCodeSheet(
  props: Readonly<{
    code: string;
    isDark: boolean;
    onRegister?: () => void;
    onDismiss?: () => void;
  }>,
) {
  const colors = getThemeColors(props.isDark);
  const { isOnline } = useApp();
  const offline = isOnline === false;
  const insets = useSafeAreaInsets();
  return (
    <View
      className="absolute bottom-0 left-0 right-0 rounded-t-3xl px-5 pt-5"
      style={{
        backgroundColor: colors.background,
        paddingBottom: bottomInsetPadding(insets.bottom, 20),
      }}
    >
      <Text
        accessibilityRole="header"
        className="mb-2 text-lg font-bold"
        style={{ color: colors.text }}
      >
        Código não encontrado
      </Text>
      <Text className="mb-5 text-base" style={{ color: colors.muted }}>
        Nenhum produto usa o código {props.code}. Cadastre agora e ele já entra na venda, ou
        continue lendo os próximos.
      </Text>
      <ActionButtonPair
        primary={{
          label: "Cadastrar",
          accessibilityLabel: "Cadastrar produto com este código",
          onPress: () => props.onRegister?.(),
          // Produto novo é online-only; continuar lendo funciona offline.
          disabled: offline,
          disabledReason: offlineReason(offline),
        }}
        secondary={{
          label: "Continuar lendo",
          accessibilityLabel: "Continuar lendo códigos",
          onPress: () => props.onDismiss?.(),
        }}
      />
    </View>
  );
}

function PermissionDenied(
  props: Readonly<{ isDark: boolean; onRequest: () => void; onClose: () => void }>,
) {
  const colors = getThemeColors(props.isDark);
  return (
    <View style={{ flex: 1 }} className="justify-center px-6">
      <Text
        accessibilityRole="header"
        className="mb-3 text-center text-xl font-bold"
        style={{ color: colors.text }}
      >
        Câmera sem permissão
      </Text>
      <Text className="mb-6 text-center text-base" style={{ color: colors.muted }}>
        Para ler o código de barras, permita o uso da câmera. Se preferir, feche e digite o código
        manualmente no campo — funciona do mesmo jeito.
      </Text>
      <ActionButtonPair
        primary={{
          label: "Permitir câmera",
          accessibilityLabel: "Permitir uso da câmera para ler código de barras",
          onPress: props.onRequest,
        }}
        secondary={{
          label: "Voltar",
          accessibilityLabel: "Voltar sem ler código",
          onPress: props.onClose,
        }}
      />
    </View>
  );
}

/**
 * Leitor de código de barras em tela cheia (expo-camera, funciona no
 * Expo Go). QR lido é só texto: vai para onScanned como qualquer
 * código, nunca abre URL. Permissão negada mostra o motivo e a saída
 * manual, sem travar quem só queria digitar o código.
 */
export function BarcodeScannerModal(props: Readonly<Props>) {
  const colors = getThemeColors(props.isDark);
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const close = () => {
    dismissKeyboard();
    setFeedback(null);
    setTorch(false);
    props.onClose();
  };

  const handleScanned = ({ data }: { data: string }) => {
    const code = normalizeBarcode(data);
    if (!code || props.unknownCode) return;
    const now = Date.now();
    const last = lastScanRef.current;
    // Mesmo código encostado na câmera não vira 10 unidades: só lê de
    // novo depois da pausa (ler duas vezes de propósito = 2 unidades).
    if (now - last.at < SCAN_COOLDOWN_MS) return;
    lastScanRef.current = { code, at: now };
    Vibration.vibrate(60);
    const result = props.onScanned(code);
    if (result) setFeedback(result);
  };

  const body = renderBody();

  function renderBody(): React.ReactNode {
    if (!permission) {
      return (
        <View style={{ flex: 1 }} className="items-center justify-center px-6">
          <Text className="text-center text-base" style={{ color: colors.text }}>
            Preparando a câmera...
          </Text>
        </View>
      );
    } else if (!permission.granted) {
      return (
        <PermissionDenied
          isDark={props.isDark}
          onRequest={() => void requestPermission()}
          onClose={close}
        />
      );
    } else {
      return (
        <View style={{ flex: 1 }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={handleScanned}
          />
          {/* Moldura de mira sobre a câmera (não bloqueia toque). */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: "32%",
              left: 32,
              right: 32,
              height: 180,
              borderWidth: 3,
              borderColor: "#FFFFFF",
              borderRadius: 24,
            }}
          />
          {feedback && !props.unknownCode ? <ScanFeedbackBanner feedback={feedback} /> : null}
          {props.unknownCode ? (
            <UnknownCodeSheet
              code={props.unknownCode}
              isDark={props.isDark}
              onRegister={props.onRegisterUnknown}
              onDismiss={() => {
                lastScanRef.current = { code: "", at: 0 };
                props.onDismissUnknown?.();
              }}
            />
          ) : null}
        </View>
      );
    }
  }

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          className="flex-row items-center justify-between px-5 pb-3"
          style={{ paddingTop: Math.max(insets.top, 16) + 8, flexShrink: 0 }}
        >
          <Text
            accessibilityRole="header"
            className="flex-1 text-2xl font-bold"
            style={{ color: colors.text }}
          >
            {props.title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? "Desligar lanterna" : "Ligar lanterna"}
            accessibilityState={{ selected: torch }}
            onPress={() => setTorch((current) => !current)}
            className="mr-2 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            {torch ? (
              <FlashlightOff color={colors.text} size={22} />
            ) : (
              <Flashlight color={colors.text} size={22} />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar leitor de código"
            onPress={close}
            className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
            style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
          >
            <X color={colors.text} size={22} />
          </Pressable>
        </View>
        <Text className="px-5 pb-3 text-base" style={{ color: colors.muted, flexShrink: 0 }}>
          {props.continuous
            ? "Aponte para o código de cada produto: ele entra na venda e a câmera continua lendo."
            : "Aponte a câmera para o código de barras do produto."}
        </Text>
        {body}
        {permission?.granted ? (
          <View
            className="border-t px-5 pt-4"
            style={{
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingBottom: bottomInsetPadding(insets.bottom, 16),
              flexShrink: 0,
            }}
          >
            <Button
              label={props.continuous ? "Concluir" : "Cancelar"}
              accessibilityLabel={
                props.continuous ? "Concluir leitura e voltar à venda" : "Cancelar leitura"
              }
              onPress={close}
            />
          </View>
        ) : null}
      </View>
      <ToastViewport isDark={props.isDark} />
    </Modal>
  );
}
