import "./global.css";

import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, type ReactNode } from "react";
import { Home, Package, ShoppingBag, UserRound, Users, WalletCards } from "lucide-react-native";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountScreen } from "./src/screens/AccountScreen";
import { CustomersScreen } from "./src/screens/CustomersScreen";
import { AuthScreen } from "./src/screens/AuthScreen";
import { FinanceScreen } from "./src/screens/FinanceScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { ProductsScreen } from "./src/screens/ProductsScreen";
import { SalesScreen } from "./src/screens/SalesScreen";
import { ConfirmDialogViewport } from "./src/components/ConfirmDialog";
import { ToastViewport } from "./src/components/Toast";
import { AppProvider, useApp } from "./src/store/AppStore";
import { getThemeColors } from "./src/theme";
import { bottomInsetPadding } from "./src/lib/keyboard";
import { isSyncStatusBarVisible, SyncStatusBar } from "./src/components/SyncStatus";
import { TopSafeAreaConsumedProvider } from "./src/components/Screen";

export type RootTabParamList = {
  Início: undefined;
  Produtos: undefined;
  Vendas: undefined;
  Clientes: undefined;
  Financeiro: undefined;
  Conta: undefined;
};

const Tabs = createBottomTabNavigator<RootTabParamList>();

// Segura a splash nativa até a sessão/cache estarem prontos: sem isso,
// ela some no primeiro frame e aparece a tela roxa vazia (fundo da
// janela) antes da Home carregar os dados.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Navigation() {
  const { isDark, products } = useApp();
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const lowStockCount = products.filter((product) => product.stock <= product.lowStockAt).length;
  const navigationTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      background: colors.background,
      card: colors.tabBar,
      text: colors.text,
      border: colors.border,
      primary: colors.primaryText,
    },
  };
  return (
    <NavigationContainer theme={navigationTheme}>
      <Tabs.Navigator
        screenOptions={{
          headerShown: false,
          // Sem tabBarHideOnKeyboard: esconder/mostrar a tab bar a
          // cada teclado causava relayout (tela piscando). Com
          // softwareKeyboardLayoutMode="resize" a janela redimensiona
          // e a tab bar fica acima do teclado, sem compensação manual.
          tabBarActiveTintColor: colors.tabActive,
          tabBarInactiveTintColor: colors.tabInactive,
          tabBarStyle: {
            backgroundColor: colors.tabBar,
            borderTopColor: colors.border,
            height: 64 + bottomInsetPadding(insets.bottom, 0),
            paddingBottom: bottomInsetPadding(insets.bottom, 8),
            paddingTop: 8,
          },
          // 6 abas: fonte menor e sem respiro lateral para o rótulo
          // mais longo ("Financeiro") caber inteiro sem cortar.
          tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
          tabBarItemStyle: { paddingHorizontal: 0 },
          tabBarBadgeStyle: {
            backgroundColor: colors.warning,
            color: isDark ? "#0F172A" : "#FFFFFF",
            fontSize: 12,
            fontWeight: "700",
          },
        }}
      >
        <Tabs.Screen
          name="Início"
          component={HomeScreen}
          options={{
            tabBarAccessibilityLabel: "Início",
            tabBarIcon: ({ color, size }) => <Home color={color} size={size} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen
          name="Produtos"
          component={ProductsScreen}
          options={{
            tabBarAccessibilityLabel:
              lowStockCount > 0 ? `Produtos, ${lowStockCount} com estoque baixo` : "Produtos",
            tabBarBadge: lowStockCount > 0 ? lowStockCount : undefined,
            tabBarIcon: ({ color, size }) => (
              <Package color={color} size={size} strokeWidth={2.2} />
            ),
          }}
        />
        <Tabs.Screen
          name="Vendas"
          component={SalesScreen}
          options={{
            tabBarAccessibilityLabel: "Vendas",
            tabBarIcon: ({ color, size }) => (
              <ShoppingBag color={color} size={size} strokeWidth={2.2} />
            ),
          }}
        />
        <Tabs.Screen
          name="Clientes"
          component={CustomersScreen}
          options={{
            tabBarAccessibilityLabel: "Clientes",
            tabBarIcon: ({ color, size }) => <Users color={color} size={size} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen
          name="Financeiro"
          component={FinanceScreen}
          options={{
            tabBarAccessibilityLabel: "Financeiro",
            tabBarIcon: ({ color, size }) => (
              <WalletCards color={color} size={size} strokeWidth={2.2} />
            ),
          }}
        />
        <Tabs.Screen
          name="Conta"
          component={AccountScreen}
          options={{
            tabBarAccessibilityLabel: "Conta",
            tabBarIcon: ({ color, size }) => (
              <UserRound color={color} size={size} strokeWidth={2.2} />
            ),
          }}
        />
      </Tabs.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <View style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <AppContent />
        </AppProvider>
      </SafeAreaProvider>
    </View>
  );
}

function AppContent() {
  const { isReady, isAuthenticated, isDark, isOnline, pendingCount } = useApp();
  const colors = getThemeColors(isDark);

  useEffect(() => {
    if (isReady) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [isReady]);

  let content: ReactNode;
  if (!isReady) {
    content = (
      <View
        accessibilityLabel="Carregando o Vitrine Fácil"
        className="flex-1 items-center justify-center px-8"
        style={{ backgroundColor: colors.background }}
      >
        <ActivityIndicator color={colors.primaryText} size="large" />
        <Text className="mt-4 text-base font-semibold" style={{ color: colors.text }}>
          Carregando…
        </Text>
      </View>
    );
  } else if (isAuthenticated) {
    content = (
      <View style={{ flex: 1 }}>
        <SyncStatusBar />
        <View style={{ flex: 1 }}>
          {/* Faixa visível consome insets.top; a Screen não duplica. */}
          <TopSafeAreaConsumedProvider consumed={isSyncStatusBarVisible(isOnline, pendingCount)}>
            <Navigation />
          </TopSafeAreaConsumedProvider>
        </View>
      </View>
    );
  } else {
    content = <AuthScreen />;
  }

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      {content}
      <ToastViewport isDark={isDark} />
      <ConfirmDialogViewport isDark={isDark} />
    </>
  );
}
