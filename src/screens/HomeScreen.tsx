import React, { useEffect, useMemo, useState } from "react";
import { isPro } from "../lib/plan";
import { BlurredValue, ProBadge, useProSheet } from "../components/ProGate";
import { Pressable, Text, View } from "react-native";
import {
  ChevronRight,
  Package,
  ShoppingBag,
  TriangleAlert,
  WalletCards,
  HandCoins,
  PackageSearch,
  Store as StoreIcon,
  Eye,
  EyeOff,
} from "lucide-react-native";
import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";

import { RootTabParamList } from "../../App";
import { Button, Card, Screen, money, offlineReason } from "../components/UI";
import { HomeSkeleton } from "../components/ScreenSkeletons";
import { CachedImage } from "../components/CachedImage";
import { TourTarget, useScreenTour } from "../components/TourOverlay";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { useApp } from "../store/AppStore";
import { summarizeReceivables } from "../lib/receivables";
import { summarizeInventoryValue, type InventoryValue } from "../lib/stock";
import { getThemeColors } from "../theme";

const HIDE_VALUES_KEY = "vitrine-facil-home-values-hidden";
const HIDDEN_VALUE = "R$ ••••";

type Props = BottomTabScreenProps<RootTabParamList, "Início">;

export function HomeScreen({ navigation }: Readonly<Props>) {
  const {
    products,
    sales,
    entries,
    currentStore,
    isDark,
    isStoreDataReady,
    storeDataError,
    isOnline,
    refreshCurrentStore,
  } = useApp();
  const colors = getThemeColors(isDark);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
  const proSheet = useProSheet();
  const tour = useScreenTour("inicio", {
    navigation,
    blocked: !isStoreDataReady || Boolean(storeDataError),
    // Tour sempre começa do topo: com a Home rolada, o card de
    // saldo ficava cortado e o anel nascia fora do lugar.
    onBeforeShow: () => setScrollToTopSignal((signal) => signal + 1),
  });
  const [failedLogoPath, setFailedLogoPath] = useState<string>();
  const [valuesHidden, setValuesHidden] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(HIDE_VALUES_KEY)
      .then((saved) => {
        if (active && saved === "1") setValuesHidden(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const toggleValuesHidden = () => {
    setValuesHidden((hidden) => {
      const next = !hidden;
      void AsyncStorage.setItem(HIDE_VALUES_KEY, next ? "1" : "0").catch(() => undefined);
      return next;
    });
  };
  const displayMoney = (value: number) => (valuesHidden ? HIDDEN_VALUE : money(value));

  const monthSummary = useMemo(() => {
    const now = new Date();
    const inCurrentMonth = (date: string) => {
      const parsed = new Date(date);
      return parsed.getMonth() === now.getMonth() && parsed.getFullYear() === now.getFullYear();
    };
    const monthEntries = entries.filter((entry) => inCurrentMonth(entry.date));
    const income = monthEntries
      .filter((entry) => entry.type === "income")
      .reduce((total, entry) => total + entry.amount, 0);
    const expenses = monthEntries
      .filter((entry) => entry.type === "expense")
      .reduce((total, entry) => total + entry.amount, 0);
    return {
      income,
      expenses,
      balance: income - expenses,
      salesCount: sales.filter((sale) => inCurrentMonth(sale.date)).length,
    };
  }, [entries, sales]);

  const receivables = useMemo(() => summarizeReceivables(sales), [sales]);
  const receivablesLabel = receivablesAccessibilityLabel(receivables, valuesHidden);
  let openLabel = "Nenhuma venda a prazo em aberto";
  if (receivables.openCount === 1) openLabel = "1 venda a prazo em aberto";
  else if (receivables.openCount > 1)
    openLabel = `${receivables.openCount} vendas a prazo em aberto`;

  const inventory = useMemo(() => summarizeInventoryValue(products), [products]);
  const inventoryLabel = inventoryAccessibilityLabel(inventory, valuesHidden);

  const stock = products.reduce((total, product) => total + product.stock, 0);
  const low = products.filter((product) => product.stock <= product.lowStockAt).length;

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <HomeSkeleton isDark={isDark} />
      </Screen>
    );
  }

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal}>
      <View className="mb-5 mt-4 flex-row items-center gap-4">
        <View
          className="h-20 w-20 items-center justify-center overflow-hidden rounded-3xl border-2"
          style={{ backgroundColor: colors.surface, borderColor: colors.primaryText }}
        >
          {currentStore?.logoPath && failedLogoPath !== currentStore.logoPath ? (
            <CachedImage
              bucket="store-logos"
              path={currentStore.logoPath}
              remoteUrl={currentStore.logoUrl}
              style={{ width: "100%", height: "100%" }}
              resizeMode="cover"
              accessibilityLabel={`Logo da loja ${currentStore.name}`}
              onError={() => setFailedLogoPath(currentStore.logoPath ?? undefined)}
            />
          ) : (
            <StoreIcon color={colors.primaryText} size={32} />
          )}
        </View>
        <View className="flex-1">
          <Text className="text-base" style={{ color: colors.muted }}>
            Bem-vinda à sua loja
          </Text>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            className="text-2xl font-bold"
            style={{ color: colors.text }}
          >
            {currentStore?.name ?? "Minha loja"}
          </Text>
        </View>
        <TourTarget tour={tour} step={1}>
          <ValuesVisibilityToggle
            hidden={valuesHidden}
            isDark={isDark}
            onPress={toggleValuesHidden}
          />
        </TourTarget>
      </View>

      {storeDataError ? (
        <Card className="mb-5">
          <View className="mb-3 flex-row items-center gap-2">
            <TriangleAlert color={colors.warning} size={22} />
            <Text className="flex-1 text-base font-semibold" style={{ color: colors.text }}>
              Não foi possível carregar os dados da loja
            </Text>
          </View>
          <Text className="mb-4 text-base leading-6" style={{ color: colors.muted }}>
            {storeDataError}
          </Text>
          {/* Ação explícita: se falhar de novo, o próprio cartão
              atualiza o motivo — sem toast duplicado nem rejeição
              não tratada aparecendo na tela. */}
          <Button
            label="Tentar novamente"
            disabled={!isOnline}
            disabledReason={offlineReason(!isOnline)}
            onPress={() => void refreshCurrentStore().catch(() => undefined)}
          />
        </Card>
      ) : null}
      <View>
        <TourTarget tour={tour} step={0}>
          <Card tone="primary" className="mb-5">
            <Text className="text-base font-medium text-violet-100">Saldo do mês</Text>
            <Text
              accessibilityLabel={`Saldo do mês: ${valuesHidden ? "valor oculto" : money(monthSummary.balance)}`}
              className="mt-2 text-3xl font-bold text-white"
            >
              {displayMoney(monthSummary.balance)}
            </Text>
            <Text className="mt-2 text-base leading-6 text-violet-100">
              Entradas {displayMoney(monthSummary.income)} · Saídas{" "}
              {displayMoney(monthSummary.expenses)}
            </Text>
            <Text className="mt-1 text-base text-violet-100">
              {monthSummary.salesCount}{" "}
              {monthSummary.salesCount === 1 ? "venda registrada" : "vendas registradas"} neste mês
            </Text>
          </Card>
        </TourTarget>

        <TourTarget tour={tour} step={2}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={receivablesLabel}
            android_ripple={{ color: colors.selectedSurface }}
            onPress={() => navigation.navigate("Vendas")}
            style={{ borderRadius: 16 }}
          >
            <Card className="mb-5">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-row items-center gap-2">
                  <HandCoins color={colors.primaryText} size={22} />
                  <Text className="text-base font-semibold" style={{ color: colors.text }}>
                    Total a receber
                  </Text>
                </View>
                <ChevronRight color={colors.muted} size={22} />
              </View>
              <Text className="mt-2 text-3xl font-bold" style={{ color: colors.primaryText }}>
                {displayMoney(receivables.total)}
              </Text>
              <Text className="mt-1 text-base" style={{ color: colors.muted }}>
                {openLabel}
              </Text>
              {receivables.overdueCount > 0 ? (
                <View className="mt-2 flex-row items-center gap-2">
                  <TriangleAlert color={colors.danger} size={18} />
                  <Text className="text-base font-semibold" style={{ color: colors.danger }}>
                    {receivables.overdueCount}{" "}
                    {receivables.overdueCount === 1 ? "vencida" : "vencidas"} ·{" "}
                    {displayMoney(receivables.overdueTotal)}
                  </Text>
                </View>
              ) : null}
            </Card>
          </Pressable>
        </TourTarget>

        <TourTarget tour={tour} step={3}>
          <InventoryCard
            inventory={inventory}
            accessibilityLabel={
              isPro(currentStore?.plan)
                ? inventoryLabel
                : "Investido em mercadorias. Recurso do plano Pro."
            }
            valuesHidden={valuesHidden}
            isDark={isDark}
            locked={!isPro(currentStore?.plan)}
            onPress={() =>
              isPro(currentStore?.plan)
                ? navigation.navigate("Produtos")
                : proSheet.showPro({
                    title: "Investido em mercadorias",
                    phrase: "Veja quanto você tem em mercadorias e quanto pode faturar.",
                  })
            }
          />
        </TourTarget>

        <View className="mb-5 flex-row gap-3">
          <Card className="flex-1">
            <Text className="text-2xl font-bold" style={{ color: colors.text }}>
              {stock}
            </Text>
            <Text className="mt-2 text-base" style={{ color: colors.muted }}>
              itens em estoque
            </Text>
          </Card>
          <Card className="flex-1">
            <View className="flex-row items-center gap-2">
              {low > 0 && <TriangleAlert color={colors.warning} size={22} />}
              <Text className="text-2xl font-bold" style={{ color: colors.warning }}>
                {low}
              </Text>
            </View>
            <Text className="mt-2 text-base" style={{ color: colors.muted }}>
              {low === 1 ? "produto com estoque baixo" : "produtos com estoque baixo"}
            </Text>
          </Card>
        </View>

        <Text
          accessibilityRole="header"
          className="mb-3 text-xl font-bold"
          style={{ color: colors.text }}
        >
          Acesso rápido
        </Text>
        <View className="gap-3">
          <Quick
            icon={<Package color={colors.primaryText} size={22} />}
            label="Produtos e estoque"
            hint="Cadastrar e acompanhar produtos"
            onPress={() => navigation.navigate("Produtos")}
          />
          <Quick
            icon={<ShoppingBag color={colors.primaryText} size={22} />}
            label="Registrar uma venda"
            hint="Vender e baixar o estoque"
            onPress={() => navigation.navigate("Vendas")}
          />
          <Quick
            icon={<WalletCards color={colors.primaryText} size={22} />}
            label="Ver financeiro"
            hint="Entradas, saídas e saldo"
            onPress={() => navigation.navigate("Financeiro")}
          />
        </View>
      </View>
      {tour.element}
      {proSheet.element}
    </Screen>
  );
}

type ReceivablesSummary = ReturnType<typeof summarizeReceivables>;

/** Rótulo acessível do card a receber, sem vazar valor oculto. */
function receivablesAccessibilityLabel(receivables: ReceivablesSummary, valuesHidden: boolean) {
  let overdueLabel = "";
  if (receivables.overdueCount > 0) {
    overdueLabel = `, ${receivables.overdueCount} vencidas`;
    if (!valuesHidden) overdueLabel += ` somando ${money(receivables.overdueTotal)}`;
  }
  const total = valuesHidden ? "valor oculto" : money(receivables.total);
  return (
    `Total a receber a prazo: ${total}, ${receivables.openCount} vendas em aberto` +
    `${overdueLabel}. Toque para ver as vendas.`
  );
}

/** Rótulo acessível do card investido, sem vazar valor oculto. */
function inventoryAccessibilityLabel(inventory: InventoryValue, valuesHidden: boolean) {
  const invested = valuesHidden ? "valor oculto" : money(inventory.invested);
  const potential = valuesHidden ? "valor oculto" : money(inventory.potentialRevenue);
  const unitLabel = inventory.units === 1 ? "item" : "itens";
  return (
    `Investido em mercadorias: ${invested} em ${inventory.units} ${unitLabel} em estoque. ` +
    `Valor potencial de venda: ${potential}. Toque para ver os produtos.`
  );
}

/** Olho do cabeçalho: oculta/mostra os valores monetários da Home. */
function ValuesVisibilityToggle({
  hidden,
  isDark,
  onPress,
}: Readonly<{ hidden: boolean; isDark: boolean; onPress: () => void }>) {
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hidden ? "Mostrar valores monetários" : "Ocultar valores monetários"}
      accessibilityState={{ selected: hidden }}
      accessibilityHint={
        hidden
          ? "Os valores da tela inicial estão ocultos"
          : "Os valores da tela inicial estão visíveis"
      }
      android_ripple={{ color: colors.selectedSurface }}
      hitSlop={8}
      onPress={onPress}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      {hidden ? (
        <EyeOff color={colors.muted} size={24} />
      ) : (
        <Eye color={colors.primaryText} size={24} />
      )}
    </Pressable>
  );
}

/** Card do total investido em mercadorias (custo × estoque). */
function inventoryDisplay(locked: boolean, valuesHidden: boolean, value: number) {
  if (locked) return <BlurredValue />;
  return valuesHidden ? HIDDEN_VALUE : money(value);
}

function InventoryCard({
  inventory,
  accessibilityLabel,
  valuesHidden,
  isDark,
  locked = false,
  onPress,
}: Readonly<{
  inventory: InventoryValue;
  accessibilityLabel: string;
  valuesHidden: boolean;
  isDark: boolean;
  locked?: boolean;
  onPress: () => void;
}>) {
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      android_ripple={{ color: colors.selectedSurface }}
      onPress={onPress}
      style={{ borderRadius: 16 }}
    >
      <Card className="mb-5">
        <View className="flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            <PackageSearch color={colors.primaryText} size={22} />
            <Text className="shrink text-base font-semibold" style={{ color: colors.text }}>
              Investido em mercadorias
            </Text>
          </View>
          {locked ? <ProBadge /> : <ChevronRight color={colors.muted} size={22} />}
        </View>
        {/* Mesmo destaque dos cards Saldo e Total a receber. Os dois
            valores se diferenciam pela cor — investido no violeta da
            marca, potencial no verde de entrada — sempre com rótulo,
            para não depender só da cor. Tokens AA nos dois temas. */}
        <Text className="mt-2 text-3xl font-bold" style={{ color: colors.primaryText }}>
          {inventoryDisplay(locked, valuesHidden, inventory.invested)}
        </Text>
        <Text className="mt-1 text-base leading-6" style={{ color: colors.muted }}>
          Potencial de venda:{" "}
          <Text className="text-xl font-bold" style={{ color: colors.success }}>
            {inventoryDisplay(locked, valuesHidden, inventory.potentialRevenue)}
          </Text>
        </Text>
        {!locked && inventory.productsWithoutCost > 0 ? (
          <Text className="mt-1 text-base leading-6" style={{ color: colors.muted }}>
            {inventory.productsWithoutCost}{" "}
            {inventory.productsWithoutCost === 1
              ? "produto sem custo informado não entra"
              : "produtos sem custo informado não entram"}{" "}
            no total investido.
          </Text>
        ) : null}
      </Card>
    </Pressable>
  );
}

function Quick({
  icon,
  label,
  hint,
  onPress,
}: Readonly<{
  icon: React.ReactNode;
  label: string;
  hint: string;
  onPress: () => void;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}`}
      onPress={onPress}
      className="min-h-[64px] flex-row items-center gap-3 rounded-2xl border p-4"
      android_ripple={{ color: colors.selectedSurface }}
      style={{ backgroundColor: colors.surface, borderColor: colors.border }}
    >
      <View className="rounded-xl p-2" style={{ backgroundColor: colors.selectedSurface }}>
        {icon}
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold" style={{ color: colors.text }}>
          {label}
        </Text>
        <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
          {hint}
        </Text>
      </View>
      <ChevronRight color={colors.muted} size={22} />
    </Pressable>
  );
}
