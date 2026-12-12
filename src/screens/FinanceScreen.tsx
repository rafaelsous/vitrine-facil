import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { ArrowDownCircle, ArrowUpCircle, Link2, Scale } from "lucide-react-native";

import {
  ActionLink,
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Screen,
  Title,
  formatMoneyInput,
  money,
  moneyInputValue,
  parseMoney,
} from "../components/UI";
import { ListSkeleton, Skeleton } from "../components/Skeleton";
import { DateField, formatDateBR } from "../components/DateField";
import { ListPaginationFooter } from "../components/ListPaginationFooter";
import { useIncrementalList } from "../components/useIncrementalList";
import { filterEntries, summarizeEntries, type EntryType } from "../lib/financeFilter";
import { confirmAction } from "../lib/confirm";

import { FinanceEntry, useApp } from "../store/AppStore";
import { errorMessage, notifyError, notifySuccess } from "../lib/toast";
import { getThemeColors } from "../theme";

type Errors = Partial<Record<"description" | "amount", string>>;

export function FinanceScreen() {
  const { entries, addEntry, updateEntry, deleteEntry, isDark, isStoreDataReady } = useApp();
  const colors = getThemeColors(isDark);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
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

  const monthSummary = useMemo(() => {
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
  }, [entries]);

  const hasDateFilter = Boolean(startDate || endDate);
  const hasFilter = hasDateFilter || typeFilter.length > 0;
  const filteredEntries = useMemo(
    () => filterEntries(entries, startDate, endDate, typeFilter),
    [entries, startDate, endDate, typeFilter],
  );
  const filteredSummary = useMemo(() => summarizeEntries(filteredEntries), [filteredEntries]);
  const entryList = useIncrementalList(
    filteredEntries,
    `${startDate?.toISOString() ?? ""}|${endDate?.toISOString() ?? ""}|${typeFilter.join(",")}`,
  );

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

  const scrollToForm = () => setScrollToTopSignal((signal) => signal + 1);

  let formTitle = "Nova entrada";
  if (editingId) formTitle = "Editar movimentação";
  else if (type === "expense") formTitle = "Nova despesa";

  const reset = () => {
    setDescription("");
    setAmount("");
    setType("expense");
    setErrors({});
    setEditingId(undefined);
    setOpen(false);
  };

  const startNew = (nextType: "income" | "expense") => {
    reset();
    setType(nextType);
    setOpen(true);
    scrollToForm();
  };

  const edit = (entry: FinanceEntry) => {
    setEditingId(entry.id);
    setType(entry.type);
    setDescription(entry.description);
    setAmount(moneyInputValue(entry.amount));
    setErrors({});
    setOpen(true);
    scrollToForm();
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
      if (editingId)
        await updateEntry(editingId, { description: description.trim(), amount: value });
      else await addEntry({ type, description: description.trim(), amount: value });
      notifySuccess(editingId ? "Movimentação atualizada." : "Movimentação registrada.");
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

  let periodLabel = "";
  if (hasDateFilter) {
    const startLabel = startDate ? formatDateBR(startDate) : "Início";
    const endLabel = endDate ? formatDateBR(endDate) : "hoje";
    periodLabel = `${startLabel} até ${endLabel} · `;
  }

  const renderEntries = () => {
    if (entries.length === 0) {
      return (
        <EmptyState
          title="Nenhuma movimentação ainda"
          message="As vendas registradas entram aqui automaticamente. Você também pode lançar despesas e outras entradas."
          actionLabel="Registrar primeira despesa"
          onAction={() => startNew("expense")}
        />
      );
    }
    if (filteredEntries.length === 0) {
      return (
        <EmptyState
          title="Nada com esses filtros"
          message="Nenhuma movimentação coincide com o período e o tipo escolhidos. Ajuste os filtros ou limpe todos."
          actionLabel="Limpar filtros"
          onAction={clearFilters}
        />
      );
    }
    return (
      <>
        {entryList.visibleItems.map((entry) => {
          const isIncome = entry.type === "income";
          const isLinkedSale = Boolean(entry.saleId);
          return (
            <Card key={entry.id} className="mb-3">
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
              {!isLinkedSale && (
                <View className="mt-1 flex-row gap-2">
                  <ActionLink
                    label="Editar"
                    accessibilityLabel={`Editar movimentação ${entry.description}`}
                    onPress={() => edit(entry)}
                  />
                  <ActionLink
                    label="Excluir"
                    accessibilityLabel={`Excluir movimentação ${entry.description}`}
                    tone="danger"
                    onPress={() => confirmDelete(entry)}
                  />
                </View>
              )}
            </Card>
          );
        })}
        <ListPaginationFooter
          visibleCount={entryList.visibleCount}
          totalCount={entryList.totalCount}
          hasMore={entryList.hasMore}
          isDark={isDark}
          onLoadMore={entryList.loadMore}
          itemLabel="movimentações"
        />
      </>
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

  return (
    <Screen scroll scrollToTopSignal={scrollToTopSignal} onNearEnd={entryList.loadMore}>
      <Title subtitle="Entradas, saídas e saldo do mês">Financeiro</Title>

      <Card tone="primary" className="mb-4">
        <Text className="text-base font-medium text-violet-100">Saldo do mês</Text>
        <Text
          accessibilityLabel={`Saldo do mês: ${money(monthSummary.balance)}`}
          className="mt-2 text-3xl font-bold text-white"
        >
          {money(monthSummary.balance)}
        </Text>
      </Card>
      <View className="mb-5 flex-row gap-3">
        <Card className="flex-1">
          <Text className="text-base font-medium" style={{ color: colors.muted }}>
            Entradas do mês
          </Text>
          <Text
            className="mt-2 text-xl font-bold"
            style={{ color: colors.success }}
            adjustsFontSizeToFit
            numberOfLines={1}
          >
            {money(monthSummary.income)}
          </Text>
        </Card>
        <Card className="flex-1">
          <Text className="text-base font-medium" style={{ color: colors.muted }}>
            Saídas do mês
          </Text>
          <Text
            className="mt-2 text-xl font-bold"
            style={{ color: colors.danger }}
            adjustsFontSizeToFit
            numberOfLines={1}
          >
            {money(monthSummary.expenses)}
          </Text>
        </Card>
      </View>

      {open ? (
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
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button label="Salvar" onPress={save} />
            </View>
            <View className="flex-1">
              <Button label="Cancelar" onPress={reset} secondary />
            </View>
          </View>
        </Card>
      ) : (
        <View className="mb-5 flex-row gap-3">
          <View className="flex-1">
            <Button label="+ Despesa" onPress={() => startNew("expense")} />
          </View>
          <View className="flex-1">
            <Button label="+ Entrada" onPress={() => startNew("income")} secondary />
          </View>
        </View>
      )}

      <Text
        accessibilityRole="header"
        className="mb-3 text-xl font-bold"
        style={{ color: colors.text }}
      >
        Movimentações
      </Text>

      <Card className="mb-4">
        <Text className="mb-3 text-base font-semibold" style={{ color: colors.text }}>
          Filtrar movimentações
        </Text>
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
        <Text className="mb-2 mt-4 text-base font-semibold" style={{ color: colors.text }}>
          Tipo de movimentação
        </Text>
        <View className="flex-row flex-wrap gap-y-2">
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
        </View>
        <Text className="mt-2 text-sm" style={{ color: colors.muted }}>
          {typeFilter.length === 0
            ? "Nenhum tipo marcado: entradas e saídas, respeitando o período."
            : "A lista mostra só o que coincide com período e tipo marcados."}
        </Text>
        {hasFilter && (
          <View className="mt-4">
            <Button label="Limpar filtros" onPress={clearFilters} secondary />
          </View>
        )}
      </Card>
      {renderEntries()}
      {filteredEntries.length > 0 && (
        <Card className="mb-4 mt-1">
          <Text
            accessibilityRole="header"
            className="text-base font-bold"
            style={{ color: colors.text }}
          >
            Resumo dos resultados
          </Text>
          <Text className="mb-4 mt-1 text-sm" style={{ color: colors.muted }}>
            {periodLabel}
            {filteredEntries.length}{" "}
            {filteredEntries.length === 1 ? "movimentação" : "movimentações"}
            {hasFilter ? " com os filtros atuais" : " (sem filtros)"}
          </Text>
          <View className="flex-row gap-3">
            <View className="flex-1 items-center">
              <ArrowUpCircle color={colors.success} size={22} />
              <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                Entradas
              </Text>
              <Text className="text-base font-bold" style={{ color: colors.success }}>
                {money(filteredSummary.income)}
              </Text>
            </View>
            <View className="flex-1 items-center">
              <ArrowDownCircle color={colors.danger} size={22} />
              <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                Saídas
              </Text>
              <Text className="text-base font-bold" style={{ color: colors.danger }}>
                {money(filteredSummary.expenses)}
              </Text>
            </View>
            <View className="flex-1 items-center">
              <Scale color={colors.primaryText} size={22} />
              <Text className="mt-1 text-sm" style={{ color: colors.muted }}>
                Saldo
              </Text>
              <Text className="text-base font-bold" style={{ color: colors.text }}>
                {money(filteredSummary.balance)}
              </Text>
            </View>
          </View>
        </Card>
      )}
    </Screen>
  );
}
