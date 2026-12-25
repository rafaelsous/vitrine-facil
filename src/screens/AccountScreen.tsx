import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  Check,
  Contrast,
  Download,
  HelpCircle,
  Minus,
  Moon,
  Package,
  Receipt,
  Sun,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

import {
  ActionButtonPair,
  ActionLink,
  Button,
  Card,
  CollapsibleSection,
  EmptyState,
  Field,
  offlineReason,
  OfflineHint,
  Screen,
  Title,
  useCloseOnBlur,
  type BlurNavigation,
} from "../components/UI";
import { StoreLogoPicker } from "../components/StoreLogoPicker";
import { isPro } from "../lib/plan";
import { ProBadge, ProLockedButton, useProSheet, type ProFeature } from "../components/ProGate";
import { CatalogSection } from "../components/CatalogSection";
import { TourTarget, useScreenTour, type TourNavigation } from "../components/TourOverlay";

import { useApp } from "../store/AppStore";
import { errorMessage, notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import {
  customersCsv,
  exportBundleFileName,
  exportFileName,
  financeCsv,
  productsCsv,
  salesCsv,
  type ExportKind,
} from "../lib/exportCsv";
import { shareCsvBundle, shareCsvFile } from "../lib/shareExport";
import { confirmAction } from "../lib/confirm";
import {
  nextThemePreference,
  THEME_PREFERENCE_LABEL,
  type ThemePreference,
} from "../lib/themePreference";
import { getThemeColors, type ThemeColors } from "../theme";

const THEME_ICON: Record<ThemePreference, LucideIcon> = {
  system: Contrast,
  light: Sun,
  dark: Moon,
};

/** Título de seção da aba Conta (Conta, Aparência, Lojas...). */
function SectionTitle({ children, colors }: Readonly<{ children: string; colors: ThemeColors }>) {
  return (
    <Text
      accessibilityRole="header"
      className="mb-3 mt-6 text-xl font-bold"
      style={{ color: colors.text }}
    >
      {children}
    </Text>
  );
}

/**
 * Linha de exportação: tocar na linha marca/desmarca o tipo para o
 * ZIP; o botão de baixar à direita exporta só aquele CSV.
 */
function SettingRow({
  icon: Icon,
  label,
  detail,
  accessibilityLabel,
  onPress,
  selected,
  onToggle,
  disabled = false,
  busy = false,
  last = false,
  colors,
}: Readonly<{
  icon: LucideIcon;
  label: string;
  detail: string;
  accessibilityLabel: string;
  onPress: () => void;
  selected: boolean;
  onToggle: () => void;
  disabled?: boolean;
  busy?: boolean;
  last?: boolean;
  colors: ThemeColors;
}>) {
  const unavailable = disabled || busy;
  return (
    <View
      className="min-h-[64px] flex-row items-center gap-2 py-3"
      style={last ? undefined : { borderBottomColor: colors.border, borderBottomWidth: 1 }}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Selecionar ${label.toLowerCase()} para exportar junto`}
        accessibilityState={{ checked: selected, disabled: unavailable }}
        disabled={unavailable}
        onPress={onToggle}
        android_ripple={{ color: colors.selectedSurface }}
        className="min-h-[56px] flex-1 flex-row items-center gap-3"
      >
        <View
          className="h-7 w-7 items-center justify-center rounded-md"
          style={{
            backgroundColor: selected ? colors.primary : colors.surface,
            borderColor: selected ? colors.primary : colors.inputBorder,
            borderWidth: 2,
          }}
        >
          {selected ? <Check color={colors.onPrimary} size={18} /> : null}
        </View>
        <View
          className="h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: colors.selectedSurface }}
        >
          <Icon color={colors.primaryText} size={22} />
        </View>
        <View className="flex-1">
          <Text className="text-base font-semibold" style={{ color: colors.text }}>
            {label}
          </Text>
          <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
            {detail}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Exporta só este arquivo CSV"
        accessibilityState={{ disabled: unavailable, busy }}
        disabled={unavailable}
        onPress={onPress}
        android_ripple={{ color: colors.selectedSurface }}
        className="h-12 w-12 items-center justify-center rounded-full"
      >
        {busy ? (
          <ActivityIndicator color={colors.primaryText} size="small" />
        ) : (
          <Download color={colors.muted} size={20} />
        )}
      </Pressable>
    </View>
  );
}

/**
 * Exportação da loja ativa: individual pelo botão de baixar da
 * linha; vários de uma vez vão num ZIP montado no aparelho (sem
 * rede: funciona offline, com os dados locais já sincronizados ou
 * pendentes). Só a loja ativa entra.
 */
// Estado limpo da seleção: nenhum tipo marcado. "Resetar" é limpar
// a seleção — voltar a "todos marcados" parecia não ter resetado.
const DEFAULT_EXPORTS: ExportKind[] = [];

function ExportDataSection({
  colors,
  onBusyChange,
  showPro,
  resetSignal = 0,
}: Readonly<{
  colors: ThemeColors;
  onBusyChange: (busy: boolean) => void;
  showPro: (feature: ProFeature) => void;
  /** Incrementar reseta a seleção (sair da aba Conta). */
  resetSignal?: number;
}>) {
  const { currentStore, products, sales, entries, customers } = useApp();
  const [exporting, setExporting] = useState<ExportKind | "pacote" | null>(null);
  const [selectedExports, setSelectedExports] = useState<ExportKind[]>(DEFAULT_EXPORTS);

  // Seleção é do momento: sair da Conta ou fechar a seção limpa
  // a seleção, sem carregar escolha antiga na próxima vez.
  const [lastResetSignal, setLastResetSignal] = useState(resetSignal);
  if (resetSignal !== lastResetSignal) {
    setLastResetSignal(resetSignal);
    setSelectedExports(DEFAULT_EXPORTS);
  }

  if (!currentStore) return null;
  if (!isPro(currentStore.plan))
    return (
      <CollapsibleSection
        title="Exportar dados da loja"
        badge={<ProBadge />}
        onLockedPress={() =>
          showPro({
            title: "Exportação em CSV",
            phrase: "Baixe produtos, clientes, vendas e financeiro em planilha.",
          })
        }
      >
        {null}
      </CollapsibleSection>
    );
  const csvContent = (kind: ExportKind, today: Date) =>
    ({
      produtos: () => productsCsv(products, today, currentStore.name),
      clientes: () => customersCsv(customers, sales, today, currentStore.name),
      vendas: () => salesCsv(sales, products, customers, today, currentStore.name),
      financeiro: () => financeCsv(entries, today, currentStore.name),
    })[kind]();

  const runExport = async (mode: ExportKind | "pacote", action: () => Promise<void>) => {
    if (exporting) return;
    setExporting(mode);
    onBusyChange(true);
    try {
      await action();
    } catch (error) {
      notifyError(errorMessage(error, "Não foi possível exportar os dados."));
    } finally {
      setExporting(null);
      onBusyChange(false);
    }
  };

  const exportData = (kind: ExportKind) =>
    runExport(kind, () =>
      shareCsvFile(exportFileName(kind, currentStore.name), csvContent(kind, new Date())),
    );

  const exportBundle = (kinds: ExportKind[]) => {
    if (kinds.length === 0) return Promise.resolve();
    const today = new Date();
    return runExport("pacote", () =>
      shareCsvBundle(
        exportBundleFileName(currentStore.name, today),
        kinds.map((kind) => ({
          name: exportFileName(kind, currentStore.name, today),
          content: csvContent(kind, today),
        })),
      ),
    );
  };

  const toggleExportKind = (kind: ExportKind) =>
    setSelectedExports((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );

  const exportRows: { kind: ExportKind; icon: LucideIcon; label: string; count: number }[] = [
    { kind: "produtos", icon: Package, label: "Produtos", count: products.length },
    { kind: "clientes", icon: Users, label: "Clientes", count: customers.length },
    { kind: "vendas", icon: Receipt, label: "Vendas", count: sales.length },
    { kind: "financeiro", icon: Wallet, label: "Financeiro", count: entries.length },
  ];
  const selectedKinds = exportRows
    .map((row) => row.kind)
    .filter((kind) => selectedExports.includes(kind));
  const allSelected = selectedExports.length === exportRows.length;
  const someSelected = selectedExports.length > 0 && !allSelected;
  const toggleAllExports = () =>
    setSelectedExports(allSelected ? [] : exportRows.map((row) => row.kind));
  const selectedLabel = selectedExports.length === 1 ? "tipo selecionado" : "tipos selecionados";
  const selectionSummary =
    selectedExports.length === 0
      ? "Nenhum selecionado."
      : `${selectedExports.length} ${selectedLabel} para o ZIP.`;

  return (
    <CollapsibleSection
      title="Exportar dados da loja"
      summary="CSV da loja ativa"
      onOpenChange={(open) => {
        if (!open) setSelectedExports(DEFAULT_EXPORTS);
      }}
    >
      <Card>
        <Text className="text-base" style={{ color: colors.muted }}>
          CSV de {currentStore.name}. Sem fotos.
        </Text>
        <View
          className="mt-2 flex-row items-center gap-2 py-2"
          style={{ borderBottomColor: colors.border, borderBottomWidth: 1 }}
        >
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={
              allSelected ? "Desselecionar todos os arquivos" : "Selecionar todos os arquivos"
            }
            accessibilityState={{
              checked: someSelected ? "mixed" : allSelected,
              disabled: exporting !== null,
            }}
            disabled={exporting !== null}
            onPress={toggleAllExports}
            android_ripple={{ color: colors.selectedSurface }}
            className="min-h-[44px] flex-1 flex-row items-center gap-3"
          >
            <View
              className="h-7 w-7 items-center justify-center rounded-md"
              style={{
                backgroundColor: allSelected || someSelected ? colors.primary : colors.surface,
                borderColor: allSelected || someSelected ? colors.primary : colors.inputBorder,
                borderWidth: 2,
              }}
            >
              {allSelected ? <Check color={colors.onPrimary} size={18} /> : null}
              {someSelected ? <Minus color={colors.onPrimary} size={18} /> : null}
            </View>
            {/* Espaço da coluna do ícone, para "Arquivo" alinhar com os nomes. */}
            <View className="w-11" />
            <Text
              accessibilityRole="header"
              className="flex-1 text-sm font-bold"
              style={{ color: colors.muted }}
            >
              Arquivo
            </Text>
          </Pressable>
          <Text
            accessibilityRole="header"
            className="w-12 text-center text-sm font-bold"
            style={{ color: colors.muted }}
          >
            Baixar
          </Text>
        </View>
        <View>
          {exportRows.map((row, index) => (
            <SettingRow
              key={row.kind}
              icon={row.icon}
              label={row.label}
              detail={`${row.count} ${row.count === 1 ? "registro" : "registros"} · CSV`}
              accessibilityLabel={`Exportar ${row.label.toLowerCase()}, ${row.count} ${row.count === 1 ? "registro" : "registros"}`}
              selected={selectedExports.includes(row.kind)}
              onToggle={() => toggleExportKind(row.kind)}
              busy={exporting === row.kind}
              disabled={exporting !== null && exporting !== row.kind}
              last={index === exportRows.length - 1}
              onPress={() => void exportData(row.kind)}
              colors={colors}
            />
          ))}
        </View>
        <Text className="mb-3 mt-1 text-sm" style={{ color: colors.muted }}>
          {selectionSummary}
        </Text>
        {/* Um botão só: o rótulo segue a seleção (todos = "Exportar
            todos", parcial = "Exportar selecionados"). Dois botões
            eram redundantes — selecionar todos já exporta todos. */}
        <Button
          label={allSelected ? "Exportar todos" : "Exportar selecionados"}
          accessibilityLabel={
            allSelected
              ? "Exportar todos os tipos em um arquivo ZIP"
              : `Exportar ${selectedExports.length} ${selectedLabel} em um arquivo ZIP`
          }
          onPress={() => void exportBundle(selectedKinds)}
          disabled={selectedExports.length === 0 || exporting !== null}
          loading={exporting === "pacote"}
        />
      </Card>
    </CollapsibleSection>
  );
}

function storeLimitReached(stores: { plan?: string }[], plan?: string) {
  return stores.length >= 1 && !isPro(plan as never);
}

function NewStoreButton({
  locked,
  offline,
  onPress,
  showPro,
}: Readonly<{
  locked: boolean;
  offline: boolean;
  onPress: () => void;
  showPro: (feature: { title: string; phrase: string }) => void;
}>) {
  if (locked)
    return (
      <ProLockedButton
        label="+ Cadastrar outra loja"
        feature={{
          title: "Mais de uma loja",
          phrase: "O plano gratuito tem 1 loja. No Pro, quantas precisar.",
        }}
        onPress={showPro}
      />
    );
  return (
    <Button
      label="+ Cadastrar outra loja"
      onPress={onPress}
      secondary
      disabled={offline}
      disabledReason={offlineReason(offline)}
    />
  );
}

function CatalogAndExportSections(props: {
  tour: ReturnType<typeof useScreenTour>;
  store: NonNullable<ReturnType<typeof useApp>["currentStore"]>;
  userId?: string;
  catalogSummary: string;
  colors: ThemeColors;
  onSaveCatalog: (settings: never) => Promise<string | undefined>;
  onExportBusyChange: (busy: boolean) => void;
  exportResetSignal: number;
  showPro: (feature: ProFeature) => void;
}) {
  const pro = isPro(props.store.plan);
  return (
    <>
      <TourTarget tour={props.tour} step={1} style={{ marginTop: 24 }}>
        <CollapsibleSection
          title="Catálogo por link"
          summary={pro ? props.catalogSummary : undefined}
          badge={pro ? undefined : <ProBadge />}
          onLockedPress={
            pro
              ? undefined
              : () =>
                  props.showPro({
                    title: "Catálogo por link",
                    phrase: "Sua vitrine online com pedido direto no WhatsApp.",
                  })
          }
        >
          {pro ? (
            <CatalogSection
              key={props.store.id}
              store={props.store}
              canEdit={props.userId === props.store.userId}
              onSave={props.onSaveCatalog as never}
            />
          ) : null}
        </CollapsibleSection>
      </TourTarget>
      <TourTarget tour={props.tour} step={2} style={{ marginTop: 24 }}>
        <ExportDataSection
          colors={props.colors}
          onBusyChange={props.onExportBusyChange}
          showPro={props.showPro}
          resetSignal={props.exportResetSignal}
        />
      </TourTarget>
    </>
  );
}

export function AccountScreen({
  navigation,
}: Readonly<{ navigation?: BlurNavigation & TourNavigation }>) {
  const {
    currentUser,
    currentStore,
    stores,
    addStore,
    updateStoreName,
    updateStoreLogo,
    updateCatalogSettings,
    switchStore,
    logout,
    isDark,
    isOnline,
    themePreference,
    setThemePreference,
  } = useApp();
  const colors = getThemeColors(isDark);
  const offline = isOnline === false;
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
  const [open, setOpen] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [editingStoreId, setEditingStoreId] = useState<string>();
  const [logoUri, setLogoUri] = useState<string>();
  const [nameError, setNameError] = useState<string>();
  const [exportBusy, setExportBusy] = useState(false);
  const [exportResetSignal, setExportResetSignal] = useState(0);
  const proSheet = useProSheet();
  const tour = useScreenTour("conta", {
    navigation,
    blocked: open || exportBusy,
  });

  const scrollToForm = () => setScrollToTopSignal((signal) => signal + 1);

  const resetForm = () => {
    setStoreName("");
    setLogoUri(undefined);
    setEditingStoreId(undefined);
    setNameError(undefined);
    setOpen(false);
  };

  // Trocar de aba fecha o formulário de loja e reseta a seleção de
  // exportação: ao voltar, aparece a conta no padrão.
  useCloseOnBlur(navigation, () => {
    resetForm();
    setExportResetSignal((signal) => signal + 1);
  });
  // Garantia do reset: ao (re)entrar na Conta a seleção também
  // limpa, mesmo se o blur anterior não tiver sido ouvido.
  useEffect(() => {
    if (!navigation) return undefined;
    return navigation.addListener("focus", () => setExportResetSignal((signal) => signal + 1));
  }, [navigation]);

  const startNewStore = () => {
    if (storeLimitReached(stores, currentStore?.plan)) {
      proSheet.showPro({
        title: "Mais de uma loja",
        phrase: "O plano gratuito tem 1 loja. No Pro, quantas precisar.",
      });
      return;
    }
    resetForm();
    setOpen(true);
    scrollToForm();
  };

  const startEditingStore = (storeId: string) => {
    const store = stores.find((item) => item.id === storeId);
    if (!store) return;
    setEditingStoreId(store.id);
    setStoreName(store.name);
    setLogoUri(store.logoUrl);
    setNameError(undefined);
    setOpen(true);
    scrollToForm();
  };

  const saveStore = async () => {
    if (!storeName.trim()) {
      setNameError("Informe o nome da loja.");
      return;
    }
    try {
      if (editingStoreId) {
        await updateStoreName(editingStoreId, storeName);
        const existingStore = stores.find((store) => store.id === editingStoreId);
        let logoWarning: string | undefined;
        if (logoUri && logoUri !== existingStore?.logoUrl) {
          logoWarning = await updateStoreLogo(editingStoreId, logoUri);
        }
        if (logoWarning) {
          notifyWarning(logoWarning);
          resetForm();
          return;
        }
      } else {
        await addStore(storeName, logoUri);
      }
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingStoreId
            ? "Não foi possível atualizar a loja."
            : "Não foi possível cadastrar a loja.",
        ),
      );
      return;
    }
    notifySuccess(editingStoreId ? "Loja atualizada." : "Loja cadastrada.");
    resetForm();
  };

  const confirmLogout = async () => {
    const confirmed = await confirmAction({
      title: "Sair da conta",
      message: "Você precisará entrar novamente com e-mail e senha.",
      confirmLabel: "Sair",
      destructive: true,
    });
    if (!confirmed) return;
    void logout().catch((error) =>
      notifyError(error instanceof Error ? error.message : "Não foi possível sair."),
    );
  };

  let catalogSummary = "Desligado";
  if (currentStore?.catalogEnabled) {
    catalogSummary = currentStore.slug ? `Ligado · ${currentStore.slug}` : "Ligado";
  }
  const ThemeIcon = THEME_ICON[themePreference];
  const nextTheme = nextThemePreference(themePreference);

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal}>
      <Title subtitle={currentUser?.email}>Conta e lojas</Title>

      <SectionTitle colors={colors}>Conta</SectionTitle>
      <Card>
        <Text className="text-base" style={{ color: colors.muted }}>
          Usuário ativo
        </Text>
        <Text className="mt-1 text-xl font-bold" style={{ color: colors.text }}>
          {currentUser?.name}
        </Text>
        <Text numberOfLines={1} className="mt-1 text-base" style={{ color: colors.muted }}>
          {currentUser?.email}
        </Text>
      </Card>

      <SectionTitle colors={colors}>Aparência</SectionTitle>
      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tema atual: ${THEME_PREFERENCE_LABEL[themePreference]}. Toque para mudar para ${THEME_PREFERENCE_LABEL[nextTheme].toLowerCase()}.`}
          onPress={() => setThemePreference(nextTheme)}
          android_ripple={{ color: colors.selectedSurface }}
          className="min-h-[64px] flex-row items-center gap-3"
        >
          <View
            className="h-11 w-11 items-center justify-center rounded-full"
            style={{ backgroundColor: colors.selectedSurface }}
          >
            <ThemeIcon color={colors.primaryText} size={22} />
          </View>
          <View className="flex-1">
            <Text className="text-base font-semibold" style={{ color: colors.text }}>
              Tema: {THEME_PREFERENCE_LABEL[themePreference]}
            </Text>
            <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
              {themePreference === "system"
                ? "Segue o dispositivo. Toque para mudar."
                : "Toque para mudar."}
            </Text>
          </View>
        </Pressable>
      </Card>

      <TourTarget tour={tour} step={0}>
        <SectionTitle colors={colors}>Lojas vinculadas</SectionTitle>
      </TourTarget>
      {open && (
        <Card className="mb-3">
          <Text
            accessibilityRole="header"
            className="mb-4 text-xl font-bold"
            style={{ color: colors.text }}
          >
            {editingStoreId ? "Editar loja" : "Nova loja"}
          </Text>
          <Field
            label={editingStoreId ? "Nome da loja" : "Nome da nova loja"}
            value={storeName}
            onChangeText={(value) => {
              setStoreName(value);
              setNameError(undefined);
            }}
            placeholder="Ex.: Loja do centro"
            required
            error={nameError}
            autoCapitalize="words"
          />
          <StoreLogoPicker
            uri={logoUri}
            cachePath={
              editingStoreId &&
              logoUri &&
              logoUri === stores.find((store) => store.id === editingStoreId)?.logoUrl
                ? (stores.find((store) => store.id === editingStoreId)?.logoPath ?? undefined)
                : undefined
            }
            onChange={setLogoUri}
            compact={Boolean(editingStoreId)}
            optional
            disabled={offline}
          />
          <ActionButtonPair
            primary={{
              label: editingStoreId ? "Salvar edição" : "Salvar",
              accessibilityLabel: editingStoreId ? "Salvar edição" : "Salvar loja",
              onPress: saveStore,
              disabled: offline,
              disabledReason: offlineReason(offline),
            }}
            secondary={{ label: "Cancelar", onPress: resetForm }}
          />
        </Card>
      )}
      {offline ? <OfflineHint text="Precisa de conexão" /> : null}
      {stores.length === 0 ? (
        <EmptyState
          title="Nenhuma loja vinculada"
          message="Cadastre uma loja para começar."
          actionLabel="Cadastrar loja"
          onAction={startNewStore}
          actionDisabled={offline}
          actionDisabledReason={offlineReason(offline)}
        />
      ) : (
        stores.map((store) => {
          const isActive = store.id === currentStore?.id;
          return (
            <Card key={store.id} className="mb-3" tone="surface">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isActive ? `${store.name}, loja ativa` : `Usar a loja ${store.name}`
                }
                accessibilityState={{ selected: isActive }}
                disabled={isActive}
                onPress={() => void switchStore(store.id)}
                className="min-h-[56px] flex-row items-center justify-between gap-3"
                android_ripple={{ color: colors.selectedSurface }}
              >
                <View className="flex-1">
                  <Text
                    numberOfLines={2}
                    className="text-lg font-semibold"
                    style={{ color: colors.text }}
                  >
                    {store.name}
                  </Text>
                  <Text className="mt-1 text-base" style={{ color: colors.muted }}>
                    {isActive ? "Loja ativa" : "Toque para usar esta loja"}
                  </Text>
                </View>
                {isActive && (
                  <View
                    className="flex-row items-center gap-1 rounded-full px-3 py-2"
                    style={{ backgroundColor: colors.selectedSurface }}
                  >
                    <Check color={colors.primaryText} size={16} />
                    <Text className="text-sm font-bold" style={{ color: colors.primaryText }}>
                      Ativa
                    </Text>
                  </View>
                )}
              </Pressable>
              <View className="mt-1 flex-row">
                <ActionLink
                  label="Editar loja"
                  accessibilityLabel={`Editar loja ${store.name}`}
                  onPress={() => startEditingStore(store.id)}
                  disabled={offline}
                  disabledReason={offlineReason(offline)}
                />
              </View>
            </Card>
          );
        })
      )}
      {!open && stores.length > 0 ? (
        <NewStoreButton
          locked={storeLimitReached(stores, currentStore?.plan)}
          offline={offline}
          onPress={startNewStore}
          showPro={proSheet.showPro}
        />
      ) : null}

      {currentStore ? (
        <CatalogAndExportSections
          tour={tour}
          store={currentStore}
          userId={currentUser?.id}
          catalogSummary={catalogSummary}
          colors={colors}
          onSaveCatalog={(settings) => updateCatalogSettings(currentStore.id, settings)}
          onExportBusyChange={setExportBusy}
          exportResetSignal={exportResetSignal}
          showPro={proSheet.showPro}
        />
      ) : null}

      <TourTarget tour={tour} step={3}>
        <SectionTitle colors={colors}>Ajuda</SectionTitle>
        <Card>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rever o tour das telas"
            accessibilityHint="Mostra as dicas de cada tela"
            onPress={() => void tour.restart()}
            android_ripple={{ color: colors.selectedSurface }}
            className="min-h-[64px] flex-row items-center gap-3"
          >
            <View
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.selectedSurface }}
            >
              <HelpCircle color={colors.primaryText} size={22} />
            </View>
            <View className="flex-1">
              <Text className="text-base font-semibold" style={{ color: colors.text }}>
                Rever o tour das telas
              </Text>
              <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
                Dicas de cada tela.
              </Text>
            </View>
          </Pressable>
        </Card>
      </TourTarget>

      <View className="mb-2 mt-8">
        <Button
          label="Sair deste usuário"
          onPress={confirmLogout}
          destructive
          disabled={offline}
          disabledReason={offlineReason(offline)}
        />
      </View>
      {tour.element}
      {proSheet.element}
    </Screen>
  );
}
