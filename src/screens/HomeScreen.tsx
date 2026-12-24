import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  ChevronRight,
  Package,
  ShoppingBag,
  TriangleAlert,
  WalletCards,
  HandCoins,
  Store as StoreIcon,
} from "lucide-react-native";
import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";

import { RootTabParamList } from "../../App";
import { Button, Card, Screen, money, offlineReason } from "../components/UI";
import { HomeSkeleton } from "../components/ScreenSkeletons";
import { CachedImage } from "../components/CachedImage";

import { useApp } from "../store/AppStore";
import { summarizeReceivables } from "../lib/receivables";
import { getThemeColors } from "../theme";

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
  const [failedLogoPath, setFailedLogoPath] = useState<string>();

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
  const overdueLabel =
    receivables.overdueCount > 0
      ? `, ${receivables.overdueCount} vencidas somando ${money(receivables.overdueTotal)}`
      : "";
  const receivablesLabel = `Total a receber a prazo: ${money(receivables.total)}, ${receivables.openCount} vendas em aberto${overdueLabel}. Toque para ver as vendas.`;
  let openLabel = "Nenhuma venda a prazo em aberto";
  if (receivables.openCount === 1) openLabel = "1 venda a prazo em aberto";
  else if (receivables.openCount > 1)
    openLabel = `${receivables.openCount} vendas a prazo em aberto`;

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
    <Screen scroll>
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
        <Card tone="primary" className="mb-5">
          <Text className="text-base font-medium text-violet-100">Saldo do mês</Text>
          <Text
            accessibilityLabel={`Saldo do mês: ${money(monthSummary.balance)}`}
            className="mt-2 text-3xl font-bold text-white"
          >
            {money(monthSummary.balance)}
          </Text>
          <Text className="mt-2 text-base leading-6 text-violet-100">
            Entradas {money(monthSummary.income)} · Saídas {money(monthSummary.expenses)}
          </Text>
          <Text className="mt-1 text-base text-violet-100">
            {monthSummary.salesCount}{" "}
            {monthSummary.salesCount === 1 ? "venda registrada" : "vendas registradas"} neste mês
          </Text>
        </Card>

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
              {money(receivables.total)}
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
                  {money(receivables.overdueTotal)}
                </Text>
              </View>
            ) : null}
          </Card>
        </Pressable>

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
    </Screen>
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
