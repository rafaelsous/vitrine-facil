import { useEffect, useRef, useState } from "react";
import { Share, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { TriangleAlert } from "lucide-react-native";

import { Button, offlineReason } from "./Button";
import { Card } from "./Card";
import { Chip } from "./Chip";
import { Field } from "./Field";
import { ToggleRow } from "./ToggleRow";
import {
  CATALOG_STOCK_DISPLAY_LABEL,
  catalogLink,
  formatCatalogPhone,
  formatCatalogPhoneInput,
  formatCatalogSlugInput,
  isValidCatalogSlug,
  normalizeCatalogPhone,
  suggestCatalogSlug,
  validateCatalogPhone,
  validateCatalogSlug,
  type CatalogStockDisplay,
} from "../lib/catalog";
import { isShareCancelled } from "../lib/shareProduct";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import type { CatalogSettings, Store } from "../store/AppStore";
import { useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";

type Feedback = { type: "success" | "warning" | "error"; message: string };

const STOCK_DISPLAY_OPTIONS: { value: CatalogStockDisplay; helper: string }[] = [
  { value: "none", helper: "A cliente vê o produto e os tamanhos, sem quantidade." },
  {
    value: "low",
    helper: "Mostra “Últimas peças” quando o estoque atinge o limite de alerta do produto.",
  },
  { value: "exact", helper: "Mostra a quantidade exata de cada produto." },
];

function feedbackColor(feedback: Feedback, colors: ReturnType<typeof getThemeColors>): string {
  if (feedback.type === "error") return colors.danger;
  if (feedback.type === "warning") return colors.warning;
  return colors.success;
}

/** Aviso persistente da seção (além do toast, que some). */
function CatalogFeedbackBanner({ feedback }: Readonly<{ feedback: Feedback }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      testID="catalog-feedback"
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="mt-4 flex-row items-start gap-2 rounded-2xl border px-4 py-3"
      style={{ backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }}
    >
      <TriangleAlert color={feedbackColor(feedback, colors)} size={22} />
      <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
        {feedback.message}
      </Text>
    </View>
  );
}

/** Link salvo e ligado: copiar, compartilhar pela folha do sistema e QR. */
function CatalogSavedLink({
  link,
  draftDiffersFromSaved,
  onCopy,
  onShare,
}: Readonly<{
  link: string;
  draftDiffersFromSaved: boolean;
  onCopy: () => void;
  onShare: () => void;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [showQr, setShowQr] = useState(false);
  return (
    <View className="mt-5">
      <Text className="text-base font-semibold" style={{ color: colors.text }}>
        Link do catálogo
      </Text>
      <Text selectable className="mt-1 text-base" style={{ color: colors.primaryText }}>
        {link}
      </Text>
      {draftDiffersFromSaved ? (
        <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
          Você mexeu na configuração: salve para o link e o catálogo acompanharem a mudança.
        </Text>
      ) : null}
      <View className="mt-3 flex-row gap-3">
        <View style={{ flex: 1 }}>
          <Button
            label="Copiar link"
            accessibilityLabel="Copiar link do catálogo"
            secondary
            onPress={onCopy}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label="Compartilhar"
            accessibilityLabel="Compartilhar link do catálogo"
            secondary
            onPress={onShare}
          />
        </View>
      </View>
      <View className="mt-3">
        <Button
          label={showQr ? "Ocultar QR code" : "Mostrar QR code"}
          accessibilityLabel={
            showQr ? "Ocultar QR code do catálogo" : "Mostrar QR code do catálogo"
          }
          secondary
          onPress={() => setShowQr((current) => !current)}
        />
      </View>
      {showQr ? (
        <View className="mt-4 items-center">
          {/* Fundo branco e margem de respiro: QR precisa de
              contraste e zona silenciosa para a câmera ler, nos
              dois temas. Gerado no aparelho, sem serviço externo. */}
          <View
            className="rounded-3xl p-4"
            style={{ backgroundColor: "#FFFFFF" }}
            accessibilityLabel={`QR code do link do catálogo: ${link}`}
          >
            <QRCode value={link} size={220} color="#000000" backgroundColor="#FFFFFF" />
          </View>
          <Text className="mt-2 text-center text-sm" style={{ color: colors.muted }}>
            Aponte a câmera para abrir o catálogo. Dá para mostrar na tela ou fotografar para
            imprimir e colar na sacola.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Configuração do catálogo por link da loja ativa (aba Conta).
 * Rascunho local + "Salvar catálogo": nada fica público antes de
 * salvar ligado, e ligar sem apelido válido é bloqueado com a
 * explicação na tela (nunca botão morto sem retorno).
 */
export function CatalogSection({
  store,
  canEdit,
  onSave,
}: Readonly<{
  store: Store;
  /** Só quem criou a loja altera a configuração (RLS do banco). */
  canEdit: boolean;
  onSave: (settings: CatalogSettings) => Promise<string | undefined>;
}>) {
  const { isDark, isOnline } = useApp();
  const offline = isOnline === false;
  const colors = getThemeColors(isDark);
  const [enabled, setEnabled] = useState(store.catalogEnabled);
  const [slug, setSlug] = useState(store.slug ?? suggestCatalogSlug(store.name));
  const [phone, setPhone] = useState(formatCatalogPhone(store.catalogWhatsapp));
  const [stockDisplay, setStockDisplay] = useState<CatalogStockDisplay>(
    store.catalogStockDisplay ?? "low",
  );
  const [slugTouched, setSlugTouched] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  // Rascunho mexido não é sobrescrito pelo refresh em segundo plano;
  // sem mexer, a tela acompanha o que veio do banco (ex.: abertura
  // com cache antigo e refresh trazendo o apelido real).
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (dirtyRef.current) return;
    setEnabled(store.catalogEnabled);
    setSlug(store.slug ?? suggestCatalogSlug(store.name));
    setPhone(formatCatalogPhone(store.catalogWhatsapp));
    setStockDisplay(store.catalogStockDisplay ?? "low");
  }, [
    store.catalogEnabled,
    store.slug,
    store.catalogWhatsapp,
    store.catalogStockDisplay,
    store.name,
  ]);

  const slugError = validateCatalogSlug(slug);
  const phoneError = validateCatalogPhone(phone);
  const savedSlug = store.slug ?? "";
  const slugChanged = Boolean(savedSlug) && slug.trim() !== savedSlug;
  const savedLink =
    store.catalogEnabled && savedSlug && isValidCatalogSlug(savedSlug)
      ? catalogLink(savedSlug)
      : undefined;
  const draftDiffersFromSaved =
    enabled !== store.catalogEnabled ||
    slug.trim() !== savedSlug ||
    (normalizeCatalogPhone(phone) ?? null) !== (store.catalogWhatsapp ?? null) ||
    stockDisplay !== (store.catalogStockDisplay ?? "low");
  const catalogUnavailable = store.catalogAvailable === false;

  const markDirty = () => {
    dirtyRef.current = true;
    setFeedback(undefined);
  };

  const toggleEnabled = (next: boolean) => {
    if (next && catalogUnavailable) {
      setFeedback({
        type: "error",
        message:
          "O catálogo ainda não está disponível: falta aplicar a migration 0011 no Supabase.",
      });
      return;
    }
    if (next && !canEdit) {
      setFeedback({
        type: "error",
        message:
          "Só quem criou a loja pode ligar o catálogo dela. Peça para a dona da loja fazer essa configuração.",
      });
      return;
    }
    if (next && slugError) {
      setSlugTouched(true);
      setFeedback({
        type: "error",
        message:
          "Escolha um apelido válido antes de ligar o catálogo: ele vira o endereço da loja.",
      });
      return;
    }
    markDirty();
    setEnabled(next);
  };

  const save = async () => {
    if (!canEdit) {
      setFeedback({
        type: "error",
        message:
          "Só quem criou a loja pode alterar o catálogo dela. Peça para a dona da loja fazer essa configuração.",
      });
      return;
    }
    if ((enabled || slug.trim()) && slugError) {
      setSlugTouched(true);
      setFeedback({ type: "error", message: slugError });
      return;
    }
    if (phoneError) {
      setPhoneTouched(true);
      setFeedback({ type: "error", message: phoneError });
      return;
    }
    setBusy(true);
    try {
      const warning = await onSave({
        slug: slug.trim(),
        catalogEnabled: enabled,
        catalogWhatsapp: phone,
        catalogStockDisplay: stockDisplay,
      });
      dirtyRef.current = false;
      if (warning) {
        setFeedback({ type: "warning", message: warning });
        notifyWarning(warning);
      } else {
        const message = enabled
          ? "Catálogo salvo e ligado. Compartilhe o link com suas clientes."
          : "Catálogo salvo.";
        setFeedback({ type: "success", message });
        notifySuccess(message);
      }
    } catch (error) {
      const message = errorMessage(error, "Não foi possível salvar o catálogo.");
      setFeedback({ type: "error", message });
      notifyError(message);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!savedLink) return;
    try {
      // Carregamento tardio: expo-clipboard é módulo nativo (vem no
      // Expo Go SDK 58, mas um dev build antigo pode não tê-lo) e
      // import no topo derrubaria a abertura do app nesse binário.
      const Clipboard = require("expo-clipboard") as typeof import("expo-clipboard");
      await Clipboard.setStringAsync(savedLink);
      setFeedback({ type: "success", message: "Link do catálogo copiado." });
      notifySuccess("Link do catálogo copiado.");
    } catch {
      setFeedback({
        type: "error",
        message: "Não foi possível copiar o link. Toque e segure o link para copiar manualmente.",
      });
    }
  };

  const shareLink = async () => {
    if (!savedLink) return;
    try {
      await Share.share({
        message: `Confira o catálogo da ${store.name}: ${savedLink}`,
      });
    } catch (error) {
      if (isShareCancelled(error)) return;
      setFeedback({ type: "error", message: "Não foi possível compartilhar o link." });
    }
  };

  return (
    <Card>
      <Text className="text-base" style={{ color: colors.muted }}>
        Um link público com os produtos da loja para mandar no status, na bio ou para a cliente: ela
        abre sem instalar nada e pede pelo WhatsApp.
      </Text>

      {catalogUnavailable ? (
        <View
          className="mt-3 flex-row items-start gap-2 rounded-2xl border px-4 py-3"
          style={{ backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }}
        >
          <TriangleAlert color={colors.warning} size={22} />
          <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
            O catálogo ainda não está disponível: falta aplicar a migration 0011 no Supabase. O
            restante do app funciona normalmente.
          </Text>
        </View>
      ) : null}
      {!canEdit ? (
        <Text className="mt-3 text-base font-semibold" style={{ color: colors.warning }}>
          Só quem criou a loja pode alterar o catálogo dela.
        </Text>
      ) : null}

      <View className="mt-2">
        <ToggleRow
          label="Catálogo ligado"
          detail={
            enabled
              ? "Quem tem o link vê os produtos visíveis da loja."
              : "Desligado: nada da loja fica público."
          }
          value={enabled}
          disabled={offline}
          onValueChange={toggleEnabled}
          accessibilityLabel="Ligar ou desligar o catálogo por link"
        />
      </View>

      <Field
        label="Apelido da loja"
        value={slug}
        onChangeText={(value) => {
          markDirty();
          setSlugTouched(true);
          setSlug(formatCatalogSlugInput(value));
        }}
        placeholder="Ex.: ana-modas"
        helperText={slugError ? undefined : `Seu link fica: ${catalogLink(slug.trim())}`}
        error={slugTouched ? (slugError ?? undefined) : undefined}
        autoCapitalize="none"
        editable={!offline}
      />
      {slugChanged ? (
        <Text className="-mt-2 mb-4 text-sm font-semibold" style={{ color: colors.warning }}>
          Ao salvar, o link antigo ({catalogLink(savedSlug)}) para de funcionar. Quem salvou o
          endereço antigo perde o acesso.
        </Text>
      ) : null}

      <Field
        label="WhatsApp público da loja"
        value={phone}
        onChangeText={(value) => {
          markDirty();
          setPhoneTouched(true);
          setPhone(formatCatalogPhoneInput(value));
        }}
        placeholder="Ex.: (11) 98765-4321"
        keyboardType="phone-pad"
        helperText="Este número fica visível para qualquer pessoa com o link do catálogo. Sem número, o catálogo funciona só como vitrine, sem botão de pedido."
        error={phoneTouched ? (phoneError ?? undefined) : undefined}
        editable={!offline}
      />

      <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
        Mostrar quantidade no catálogo
      </Text>
      <View className="mb-2 flex-row flex-wrap gap-y-2">
        {STOCK_DISPLAY_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={CATALOG_STOCK_DISPLAY_LABEL[option.value]}
            selected={stockDisplay === option.value}
            onPress={() => {
              markDirty();
              setStockDisplay(option.value);
            }}
          />
        ))}
      </View>
      <Text className="mb-4 text-sm" style={{ color: colors.muted }}>
        {STOCK_DISPLAY_OPTIONS.find((option) => option.value === stockDisplay)?.helper}
      </Text>

      <Button
        label="Salvar catálogo"
        accessibilityLabel="Salvar configuração do catálogo"
        onPress={() => void save()}
        loading={busy}
        disabled={offline}
        disabledReason={offlineReason(offline)}
      />

      {feedback ? <CatalogFeedbackBanner feedback={feedback} /> : null}

      {savedLink ? (
        <CatalogSavedLink
          link={savedLink}
          draftDiffersFromSaved={draftDiffersFromSaved}
          onCopy={() => void copyLink()}
          onShare={() => void shareLink()}
        />
      ) : (
        <Text className="mt-4 text-sm" style={{ color: colors.muted }}>
          {store.catalogEnabled
            ? "Salve um apelido válido para o link do catálogo aparecer aqui."
            : "Ligue o catálogo e salve para copiar, compartilhar e mostrar o QR code do link."}
        </Text>
      )}
    </Card>
  );
}
