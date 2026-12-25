import { isPro } from "../lib/plan";
import { ProLockedButton, ProLockedRow, useProSheet } from "../components/ProGate";
import { useMemo, useState } from "react";
import { FlatList, ScrollView, Text, View } from "react-native";
import { Link2, SlidersHorizontal } from "lucide-react-native";

import {
  ActionButtonPair,
  ActionLink,
  BottomActionBar,
  Card,
  Chip,
  CollapsibleSection,
  EmptyState,
  Field,
  offlineReason,
  OfflineHint,
  Screen,
  Title,
  useCloseOnBlur,
  useResetOnBlur,
  useListRefreshControl,
  type BlurNavigation,
  formatMoneyInput,
  money,
  moneyInputValue,
  parseMoney,
} from "../components/UI";
import { ListSkeleton, Skeleton } from "../components/Skeleton";
import { DateField, formatDateBR } from "../components/DateField";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { TourTarget, useScreenTour } from "../components/TourOverlay";
import { useIncrementalList } from "../components/useIncrementalList";
import { filterEntries, summarizeEntries, type EntryType } from "../lib/financeFilter";
import { confirmAction } from "../lib/confirm";
import { dismissKeyboard } from "../lib/keyboard";

import { FinanceEntry, useApp } from "../store/AppStore";
import { errorMessage, notifyError, notifySuccess } from "../lib/toast";
import { getThemeColors } from "../theme";

type Errors = Partial<Record<"description" | "amount", string>>;

type MonthSummary = { income: number; expenses: number; balance: number };

/** Resumo do filtro ativo ao lado do título recolhível "Filtros". */
function filterSummaryText(
  hasFilter: boolean,
  periodLabel: string,
  typeFilter: EntryType[],
): string {
  if (!hasFilter) return "período e tipo";
  const types = typeFilter.map((item) => (item === "income" ? "Entradas" : "Saídas")).join(" e ");
  return `${periodLabel}${types}`.trim() || "ativos";
}

/**
 * Resumo do mês no cabeçalho fixo do Financeiro, em faixa compacta de
 * uma linha: a lista de movimentações é quem precisa da altura.
 */
function MonthSummaryCard({ summary }: Readonly<{ summary: MonthSummary }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      className="mb-2 flex-row items-center justify-between gap-3 rounded-3xl px-4 py-3"
      style={{ backgroundColor: colors.primary }}
    >
      <View className="flex-1">
        <Text className="text-sm font-medium text-violet-100">Saldo do mês</Text>
        <Text
          accessibilityLabel={`Saldo do mês: ${money(summary.balance)}`}
          className="text-2xl font-bold text-white"
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {money(summary.balance)}
        </Text>
      </View>
      <View className="items-end">
        <Text className="text-sm text-violet-100">Entradas {money(summary.income)}</Text>
        <Text className="text-sm text-violet-100">Saídas {money(summary.expenses)}</Text>
      </View>
    </View>
  );
}

/**
 * Resumo dos resultados sempre visível, sem cobrir a lista: faixa fixa
 * entre a lista e a barra de ação, somando todos os filtrados (não só
 * os exibidos na paginação).
 */
function ResultsSummaryStrip({
  summary,
  count,
  visibleCount,
  periodLabel,
  hasFilter,
  isDark,
}: Readonly<{
  summary: MonthSummary;
  count: number;
  visibleCount: number;
  periodLabel: string;
  hasFilter: boolean;
  isDark: boolean;
}>) {
  const colors = getThemeColors(isDark);
  const columns = [
    { label: "Entradas", value: summary.income, color: colors.success },
    { label: "Saídas", value: summary.expenses, color: colors.danger },
    { label: "Saldo", value: summary.balance, color: colors.text },
  ];
  return (
    <View
      className="-mx-5 border-t px-5 py-2"
      style={{ backgroundColor: colors.background, borderColor: colors.border }}
    >
      <Text accessibilityRole="header" className="text-sm font-bold" style={{ color: colors.text }}>
        Resumo dos resultados · {periodLabel}
        {count} {count === 1 ? "movimentação" : "movimentações"}
        {hasFilter ? " com os filtros atuais" : " (sem filtros)"}
        {visibleCount < count ? ` · exibindo ${visibleCount} de ${count}` : ""}
      </Text>
      <View className="mt-1 flex-row gap-3">
        {columns.map((column) => (
          <View key={column.label} className="flex-1 flex-row items-baseline gap-1">
            <Text className="text-sm" style={{ color: colors.muted }}>
              {column.label}
            </Text>
            <Text
              className="flex-1 text-base font-bold"
              style={{ color: column.color }}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {money(column.value)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Resumo do mês corrente (entradas, saídas e saldo). */
function currentMonthSummary(entries: FinanceEntry[]): MonthSummary {
  const now = new Date();
  const monthEntries = entries.filter((entry) => {
    const date = new Date(entry.date);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const income = monthEntries
    .filter((entry) => entry.type === "income")
    .reduce((total, entry) => total + entry.amount, 0);
  const expenses = monthEntries
    .filter((entry) => entry.type === "expense")
    .reduce((total, entry) => total + entry.amount, 0);
  return { income, expenses, balance: income - expenses };
}

/** Rótulo do período filtrado ("01/12/2026 até hoje · "), vazio sem filtro. */
function periodLabelText(startDate: Date | null, endDate: Date | null): string {
  if (!startDate && !endDate) return "";
  const startLabel = startDate ? formatDateBR(startDate) : "Início";
  const endLabel = endDate ? formatDateBR(endDate) : "hoje";
  return `${startLabel} até ${endLabel} · `;
}

/**
 * Cartão de uma movimentação. Editar/Excluir só em lançamento manual
 * já sincronizado; offline ficam desabilitados com o motivo (a
 * explicação aparece uma vez acima da lista, não em cada cartão).
 */
function EntryCard({
  entry,
  offline,
  onEdit,
  onDelete,
}: Readonly<{
  entry: FinanceEntry;
  offline: boolean;
  onEdit: (entry: FinanceEntry) => void;
  onDelete: (entry: FinanceEntry) => void;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const isIncome = entry.type === "income";
  const isLinkedSale = Boolean(entry.saleId);
  return (
    <Card className="mb-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-base font-semibold" style={{ color: colors.text }}>
            {entry.description}
          </Text>
          <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
            {formatDateBR(new Date(entry.date))} · {isIncome ? "Entrada" : "Saída"}
          </Text>
          {isLinkedSale && (
            <View className="mt-1 flex-row items-center gap-1">
              <Link2 color={colors.muted} size={14} />
              <Text className="text-sm" style={{ color: colors.muted }}>
                Vinculada a uma venda
              </Text>
            </View>
          )}
        </View>
        <Text
          className="text-base font-bold"
          style={{ color: isIncome ? colors.success : colors.danger }}
        >
          {isIncome ? "+" : "-"}
          {money(entry.amount)}
        </Text>
      </View>
      {entry.pending ? (
        <Text className="mt-1 text-sm font-semibold" style={{ color: colors.warning }}>
          Pendente de sincronização
        </Text>
      ) : null}
      {!isLinkedSale && (
        <View className="mt-1 flex-row gap-2">
          <ActionLink
            label="Editar"
            accessibilityLabel={`Editar movimentação ${entry.description}`}
            onPress={() => onEdit(entry)}
            disabled={offline}
            disabledReason={offlineReason(offline)}
          />
          <ActionLink
            label="Excluir"
            accessibilityLabel={`Excluir movimentação ${entry.description}`}
            tone="danger"
            onPress={() => onDelete(entry)}
            disabled={offline}
            disabledReason={offlineReason(offline)}
          />
        </View>
      )}
    </Card>
  );
}

export function FinanceScreen({ navigation }: Readonly<{ navigation?: BlurNavigation }>) {
  const {
    entries,
    addEntry,
    updateEntry,
    deleteEntry,
    isDark,
    isStoreDataReady,
    isOnline,
    currentStore,
  } = useApp();
  const offline = isOnline === false;
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [type, setType] = useState<"income" | "expense">("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  // Tipos marcados no filtro; vazio = entradas e saídas.
  const [typeFilter, setTypeFilter] = useState<EntryType[]>([]);
  const proSheet = useProSheet();
  const tour = useScreenTour("financeiro", {
    navigation,
    blocked: !isStoreDataReady || open,
  });

  const monthSummary = useMemo(() => currentMonthSummary(entries), [entries]);

  const hasDateFilter = Boolean(startDate || endDate);
  const hasFilter = hasDateFilter || typeFilter.length > 0;
  const pro = isPro(currentStore?.plan);
  const filteredEntries = useMemo(
    () =>
      pro
        ? filterEntries(entries, startDate, endDate, typeFilter)
        : entries.filter((e) => {
            const d = new Date(e.date);
            const n = new Date();
            return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
          }),
    [entries, startDate, endDate, typeFilter, pro],
  );
  const filteredSummary = useMemo(() => summarizeEntries(filteredEntries), [filteredEntries]);
  const entryList = useIncrementalList(
    filteredEntries,
    `${startDate?.toISOString() ?? ""}|${endDate?.toISOString() ?? ""}|${typeFilter.join(",")}`,
  );
  const refreshControl = useListRefreshControl("Não foi possível atualizar as movimentações.");

  const changeStartDate = (date: Date | null) => {
    setStartDate(date);
    if (date && endDate && date > endDate) setEndDate(date);
  };
  const changeEndDate = (date: Date | null) => {
    setEndDate(date);
    if (date && startDate && date < startDate) setStartDate(date);
  };
  const toggleTypeFilter = (entryType: EntryType) =>
    setTypeFilter((current) =>
      current.includes(entryType)
        ? current.filter((item) => item !== entryType)
        : [...current, entryType],
    );
  const clearFilters = () => {
    setStartDate(null);
    setEndDate(null);
    setTypeFilter([]);
  };

  let formTitle = "Nova entrada";
  if (editingId) formTitle = "Editar movimentação";
  else if (type === "expense") formTitle = "Nova despesa";

  const reset = () => {
    // Cancelar/salvar fecha o teclado junto: sem foco restaurado
    // na busca e sem o pisca da barra inferior ao fechar.
    dismissKeyboard();
    setDescription("");
    setAmount("");
    setType("expense");
    setErrors({});
    setEditingId(undefined);
    setOpen(false);
  };

  // Trocar de aba fecha o formulário: ao voltar, aparece a lista.
  useCloseOnBlur(navigation, reset);
  // Filtros de período e tipo voltam ao padrão ao trocar de aba.
  useResetOnBlur(navigation, clearFilters);

  const startNew = (nextType: "income" | "expense") => {
    reset();
    setType(nextType);
    setOpen(true);
  };

  const edit = (entry: FinanceEntry) => {
    setEditingId(entry.id);
    setType(entry.type);
    setDescription(entry.description);
    setAmount(moneyInputValue(entry.amount));
    setErrors({});
    setOpen(true);
  };

  const save = async () => {
    const value = parseMoney(amount);
    const nextErrors: Errors = {};
    if (!description.trim()) nextErrors.description = "Informe a descrição.";
    if (!Number.isFinite(value) || value <= 0)
      nextErrors.amount = "Informe um valor válido, como 150,00.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    try {
      let queued = false;
      if (editingId)
        await updateEntry(editingId, { description: description.trim(), amount: value });
      else queued = await addEntry({ type, description: description.trim(), amount: value });
      let successMessage = editingId ? "Movimentação atualizada." : "Movimentação registrada.";
      if (queued) {
        successMessage =
          "Movimentação registrada sem conexão: será enviada quando houver internet.";
      }
      notifySuccess(successMessage);
      reset();
    } catch (error) {
      notifyError(
        errorMessage(
          error,
          editingId
            ? "Não foi possível atualizar a movimentação."
            : "Não foi possível registrar a movimentação.",
        ),
      );
    }
  };

  const confirmDelete = async (entry: FinanceEntry) => {
    const confirmed = await confirmAction({
      title: "Excluir movimentação",
      message: `Deseja excluir "${entry.description}" (${money(entry.amount)})?`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    void deleteEntry(entry.id)
      .then(() => notifySuccess("Movimentação excluída."))
      .catch((error) =>
        notifyError(
          error instanceof Error ? error.message : "Não foi possível excluir a movimentação.",
        ),
      );
  };

  const periodLabel = periodLabelText(startDate, endDate);

  const renderEmptyList = () => {
    if (entries.length === 0) {
      return (
        <EmptyState
          title="Nenhuma movimentação ainda"
          message="As vendas registradas entram aqui automaticamente. Você também pode lançar despesas e outras entradas pelos botões abaixo."
        />
      );
    }
    return (
      <EmptyState
        title="Nada com esses filtros"
        message="Nenhuma movimentação coincide com o período e o tipo escolhidos. Ajuste os filtros ou limpe todos."
        actionLabel="Limpar filtros"
        onAction={clearFilters}
      />
    );
  };

  if (!isStoreDataReady) {
    return (
      <Screen scroll>
        <Title subtitle="Carregando movimentações...">Financeiro</Title>
        <View className="mb-5 flex-row gap-3">
          <Skeleton isDark={isDark} className="h-28 flex-1 rounded-3xl" />
          <Skeleton isDark={isDark} className="h-28 flex-1 rounded-3xl" />
        </View>
        <ListSkeleton isDark={isDark} />
      </Screen>
    );
  }

  const financeProFeature = {
    title: "Financeiro completo",
    phrase: "Lance despesas e entradas e filtre por período e tipo.",
  };
  let bottomAction: React.ReactNode = (
    <View className="flex-row gap-3">
      <View style={{ flex: 1 }}>
        <ProLockedButton label="+ Despesa" feature={financeProFeature} onPress={proSheet.showPro} />
      </View>
      <View style={{ flex: 1 }}>
        <ProLockedButton label="+ Entrada" feature={financeProFeature} onPress={proSheet.showPro} />
      </View>
    </View>
  );
  if (open)
    bottomAction = (
      <ActionButtonPair
        primary={{
          label: "Salvar",
          onPress: save,
          disabled: offline && Boolean(editingId),
          disabledReason: offlineReason(offline && Boolean(editingId)),
        }}
        secondary={{ label: "Cancelar", onPress: reset }}
      />
    );
  else if (pro)
    bottomAction = (
      <TourTarget tour={tour} step={1}>
        <ActionButtonPair
          primary={{ label: "+ Despesa", onPress: () => startNew("expense") }}
          secondary={{ label: "+ Entrada", onPress: () => startNew("income") }}
        />
      </TourTarget>
    );

  return (
    <Screen>
      {/* Cabeçalho fixo: título, resumo do mês e filtros não rolam;
          só a lista de movimentações rola. No formulário o título da
          tela sai e a altura vai para os campos com o teclado aberto. */}
      {!open && (
        <Title subtitle="Entradas, saídas e saldo do mês" compact>
          Financeiro
        </Title>
      )}

      {open ? (
        /* Formulário em modo foco: rola no espaço da lista e a barra
           inferior vira Salvar/Cancelar, sempre alcançável. */
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <Card className="mb-5">
            <Text
              accessibilityRole="header"
              className="mb-4 text-xl font-bold"
              style={{ color: colors.text }}
            >
              {formTitle}
            </Text>
            {!editingId && (
              <>
                <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
                  Tipo
                </Text>
                <View className="mb-4 flex-row">
                  <Chip
                    label="Despesa"
                    selected={type === "expense"}
                    onPress={() => setType("expense")}
                  />
                  <Chip
                    label="Entrada"
                    selected={type === "income"}
                    onPress={() => setType("income")}
                  />
                </View>
              </>
            )}
            <Field
              label="Descrição"
              value={description}
              onChangeText={setDescription}
              placeholder={
                type === "expense" ? "Ex.: Compra de mercadoria" : "Ex.: Venda fora do app"
              }
              required
              error={errors.description}
            />
            <Field
              label="Valor (R$)"
              value={amount}
              onChangeText={(value) => setAmount(formatMoneyInput(value))}
              keyboardType="decimal-pad"
              placeholder="Ex.: 150,00"
              required
              error={errors.amount}
            />
          </Card>
        </ScrollView>
      ) : (
        <>
          <TourTarget tour={tour} step={0}>
            <MonthSummaryCard summary={monthSummary} />
          </TourTarget>

          {!pro && entries.length > 0 && (
            <View className="mb-3">
              <ProLockedRow
                title="Filtros"
                feature={financeProFeature}
                onPress={proSheet.showPro}
              />
            </View>
          )}
          {pro && entries.length > 0 && (
            <TourTarget tour={tour} step={2}>
              <CollapsibleSection
                compact
                highlighted
                icon={<SlidersHorizontal color="#FFFFFF" size={18} />}
                title="Filtros"
                summary={filterSummaryText(hasFilter, periodLabel, typeFilter)}
              >
                <View className="pb-3 pt-1">
                  <View className="flex-row gap-3">
                    <DateField
                      label="Data inicial"
                      value={startDate}
                      onChange={changeStartDate}
                      maximumDate={endDate ?? undefined}
                    />
                    <DateField
                      label="Data final"
                      value={endDate}
                      onChange={changeEndDate}
                      minimumDate={startDate ?? undefined}
                    />
                  </View>
                  <View className="mt-3 flex-row flex-wrap items-center gap-y-2">
                    <Chip
                      label="Entradas"
                      selected={typeFilter.includes("income")}
                      onPress={() => toggleTypeFilter("income")}
                    />
                    <Chip
                      label="Saídas"
                      selected={typeFilter.includes("expense")}
                      onPress={() => toggleTypeFilter("expense")}
                    />
                    {hasFilter && (
                      <ActionLink
                        label="Limpar filtros"
                        accessibilityLabel="Limpar filtros"
                        onPress={clearFilters}
                      />
                    )}
                  </View>
                  <Text className="mt-2 text-sm" style={{ color: colors.muted }}>
                    {typeFilter.length === 0
                      ? "Nenhum tipo marcado: entradas e saídas, respeitando o período."
                      : "A lista mostra só o que coincide com período e tipo marcados."}
                  </Text>
                </View>
              </CollapsibleSection>
            </TourTarget>
          )}

          {offline ? (
            <OfflineHint text="Precisa de conexão para editar ou excluir movimentações" />
          ) : null}
          <FlatList
            showsVerticalScrollIndicator={false}
            style={{ flex: 1 }}
            data={entryList.visibleItems}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <EntryCard entry={item} offline={offline} onEdit={edit} onDelete={confirmDelete} />
            )}
            onEndReached={entryList.loadMore}
            onEndReachedThreshold={0.4}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            nestedScrollEnabled
            removeClippedSubviews={false}
            contentContainerStyle={{ paddingBottom: 16 }}
            refreshControl={refreshControl}
            ListEmptyComponent={renderEmptyList()}
            ListFooterComponent={
              <ListPaginationFooter
                visibleCount={entryList.visibleCount}
                totalCount={entryList.totalCount}
                hasMore={entryList.hasMore}
                isDark={isDark}
                onLoadMore={entryList.loadMore}
                itemLabel="movimentações"
              />
            }
          />

          {/* Resumo dos resultados sempre visível, sem cobrir a lista:
              faixa fixa entre a lista e a barra de ação. Soma todos os
              filtrados, não só os exibidos na paginação. */}
          {filteredEntries.length > 0 && (
            <TourTarget tour={tour} step={3}>
              <ResultsSummaryStrip
                summary={filteredSummary}
                count={filteredEntries.length}
                visibleCount={entryList.visibleCount}
                periodLabel={periodLabel}
                hasFilter={hasFilter}
                isDark={isDark}
              />
            </TourTarget>
          )}
        </>
      )}

      {/* Ação primária fixa inferior, padrão das telas de lista. */}
      <BottomActionBar>{bottomAction}</BottomActionBar>
      {tour.element}
      {proSheet.element}
    </Screen>
  );
}
