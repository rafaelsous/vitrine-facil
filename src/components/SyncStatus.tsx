import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CloudOff, RefreshCw, TriangleAlert, X } from "lucide-react-native";

import { useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { confirmAction } from "../lib/confirm";
import { bottomInsetPadding } from "../lib/keyboard";
import { outboxOperationLabel, type OutboxOperation } from "../lib/outbox";
import { money } from "./UI";
import { Button, offlineReason } from "./Button";
import { ModalKeyboardContainer } from "./AppKeyboardAvoidingView";

/**
 * Indicador global de sincronização (local-first transparente):
 * faixa fina no topo só quando a pendência é real para a usuária —
 * offline, falha, conflito ou demora além do limiar. Sincronização
 * rápida online não mostra nada. Tocável para abrir a lista do que
 * espera, com tentar agora e, em conflito, descartar sabendo o que
 * perde.
 */

function operationSummary(operation: OutboxOperation): string {
  const payload = operation.payload;
  if (operation.type === "sale" || operation.type === "sale_update") {
    const sale = payload.sale as { total?: number };
    return sale.total ? money(sale.total) : "";
  }
  if (operation.type === "customer" || operation.type === "customer_update") {
    return (payload.customer as { name?: string }).name ?? "";
  }
  if (operation.type === "sale_payment") {
    return money(Number(payload.amount ?? 0));
  }
  if (operation.type === "product") {
    return (payload.product as { name?: string }).name ?? "";
  }
  if (operation.type === "store_name") {
    return String(payload.name ?? "");
  }
  if (operation.type === "catalog_settings") {
    const settings = payload.settings as { slug?: string };
    return settings.slug ?? "";
  }
  const entry = payload.entry as { description?: string; amount?: number } | undefined;
  if (entry) {
    return [entry.description, entry.amount ? money(entry.amount) : ""].filter(Boolean).join(" · ");
  }
  return "";
}

function statusLabel(operation: OutboxOperation, isOnline: boolean): string {
  if (operation.status === "conflict") return "Precisa de atenção";
  if (operation.status === "syncing") return "Enviando…";
  return isOnline ? "Aguardando envio" : "Aguardando conexão";
}

function bannerMessage(params: {
  isOnline: boolean;
  pendingCount: number;
  conflictCount: number;
  isSyncing: boolean;
}): string {
  const { isOnline, pendingCount, conflictCount, isSyncing } = params;
  if (conflictCount > 0) {
    return `${conflictCount} ${conflictCount === 1 ? "registro precisa" : "registros precisam"} de atenção`;
  }
  if (isSyncing) return "Sincronizando registros pendentes…";
  if (!isOnline && pendingCount > 0) {
    return `Sem conexão · ${pendingCount} ${pendingCount === 1 ? "registro pendente" : "registros pendentes"}`;
  }
  if (!isOnline) return "Sem conexão · vendas e registros funcionam offline";
  return `${pendingCount} ${pendingCount === 1 ? "registro pendente" : "registros pendentes"} de sincronização`;
}

/** A faixa só some online e sem pendência; App usa o mesmo critério
 * para saber se ela consumiu a safe area superior. */
export function isSyncStatusBarVisible(isOnline: boolean, pendingCount: number): boolean {
  return !isOnline || pendingCount > 0;
}

export function SyncStatusBar() {
  const {
    isOnline,
    pendingOperations,
    pendingCount,
    conflictCount,
    isSyncing,
    syncNow,
    retryOperation,
    discardOperation,
    isDark,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();

  if (!isSyncStatusBarVisible(isOnline, pendingCount)) return null;

  const message = bannerMessage({ isOnline, pendingCount, conflictCount, isSyncing });
  let Icon = CloudOff;
  if (conflictCount > 0) Icon = TriangleAlert;
  else if (isSyncing) Icon = RefreshCw;
  const tone = conflictCount > 0 ? colors.danger : colors.warning;

  const confirmDiscard = async (operation: OutboxOperation) => {
    const confirmed = await confirmAction({
      title: "Descartar registro pendente",
      message: `O registro "${outboxOperationLabel(operation.type)} ${operationSummary(operation)}" será apagado deste aparelho e não entrará no sistema. Isso não pode ser desfeito.`,
      confirmLabel: "Descartar",
      destructive: true,
    });
    if (confirmed) await discardOperation(operation.id);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${message}. Toque para ver as pendências de sincronização.`}
        onPress={() => setOpen(true)}
        className="flex-row items-center justify-center gap-2 px-4"
        style={{
          backgroundColor: colors.selectedSurface,
          // A faixa mora acima da navegação, fora da Screen: sem o
          // inset superior aqui, o texto ficava por trás da barra de
          // status (edge-to-edge). O fundo tingido sobe atrás dela e
          // o conteúdo desce; a Screen não soma o inset de novo
          // (TopSafeAreaConsumedProvider no App).
          paddingTop: insets.top + 8,
          paddingBottom: 8,
        }}
      >
        <Icon color={tone} size={16} />
        <Text className="text-sm font-semibold" style={{ color: colors.text }}>
          {message}
        </Text>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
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
              Pendências de sincronização
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar pendências"
              onPress={() => setOpen(false)}
              className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full border"
              style={{ borderColor: colors.inputBorder, backgroundColor: colors.surface }}
            >
              <X color={colors.text} size={22} />
            </Pressable>
          </View>
          <Text className="px-5 pb-3 text-base" style={{ color: colors.muted }}>
            {isOnline
              ? "Estes registros estão guardados no aparelho e serão enviados automaticamente."
              : "Você está sem conexão. Estes registros estão guardados no aparelho e serão enviados quando a internet voltar."}
          </Text>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 20 }}
            showsVerticalScrollIndicator={false}
          >
            {pendingOperations.length === 0 ? (
              <Text className="py-6 text-base" style={{ color: colors.muted }}>
                Nenhuma pendência. Tudo sincronizado.
              </Text>
            ) : (
              pendingOperations.map((operation) => (
                <View
                  key={operation.id}
                  className="mb-3 rounded-3xl border p-4"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <Text className="text-base font-bold" style={{ color: colors.text }}>
                    {outboxOperationLabel(operation.type)} {operationSummary(operation)}
                  </Text>
                  <Text
                    className="mt-1 text-sm font-semibold"
                    style={{
                      color: operation.status === "conflict" ? colors.danger : colors.warning,
                    }}
                  >
                    {statusLabel(operation, isOnline)}
                  </Text>
                  {operation.lastError ? (
                    <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                      {operation.lastError}
                    </Text>
                  ) : null}
                  {operation.status === "conflict" ? (
                    <View className="mt-3 flex-row gap-3">
                      <View style={{ flex: 1.3 }}>
                        <Button
                          label="Tentar agora"
                          disabled={!isOnline}
                          disabledReason={offlineReason(!isOnline)}
                          onPress={() => void retryOperation(operation.id)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Descartar"
                          secondary
                          onPress={() => void confirmDiscard(operation)}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>
          <View
            className="border-t px-5 pt-3"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              // Nunca insets.bottom cru: com teclado ele vira a altura
              // do teclado e infla o rodapé (medido em 2026-12-23).
              paddingBottom: bottomInsetPadding(insets.bottom, 16),
              flexShrink: 0,
            }}
          >
            <Button
              label={isSyncing ? "Sincronizando…" : "Sincronizar agora"}
              disabled={!isOnline}
              disabledReason={offlineReason(!isOnline)}
              onPress={() => void syncNow()}
            />
          </View>
        </ModalKeyboardContainer>
      </Modal>
    </>
  );
}
