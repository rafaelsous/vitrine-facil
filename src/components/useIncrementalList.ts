import { useCallback, useState } from "react";

export const PAGE_SIZE = 20;

/**
 * Paginação incremental client-side: mostra PAGE_SIZE itens e carrega
 * mais PAGE_SIZE a cada vez que a rolagem chega perto do fim
 * (onEndReached da FlatList ou onNearEnd do Screen). Mudar a chave de
 * reset (busca/filtro) volta para a primeira página.
 */
export function useIncrementalList<T>(items: T[], resetKey: string) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  // Reset ao mudar busca/filtro, ajustando o estado durante a
  // renderização (padrão recomendado pelo React, sem efeito).
  const [previousResetKey, setPreviousResetKey] = useState(resetKey);
  if (resetKey !== previousResetKey) {
    setPreviousResetKey(resetKey);
    setVisibleCount(PAGE_SIZE);
  }

  const loadMore = useCallback(() => {
    setVisibleCount((current) => (current >= items.length ? current : current + PAGE_SIZE));
  }, [items.length]);

  return {
    visibleItems: items.slice(0, visibleCount),
    visibleCount: Math.min(visibleCount, items.length),
    totalCount: items.length,
    hasMore: visibleCount < items.length,
    loadMore,
  };
}
