-- Vitrine Fácil — limpar dados de teste e deixar pronto para uso real
--
-- O QUE APAGA: produtos, variações, fotos (registros), vendas, itens de
-- venda e movimentações financeiras de TODAS as lojas.
-- O QUE MANTÉM: usuários (auth + profiles), lojas, vínculos de membros
-- e a logo da loja. A cliente entra com o login atual e encontra a loja
-- vazia, pronta para cadastrar os produtos reais.
--
-- Arquivos do Storage NÃO são apagados por este SQL (apagar a linha em
-- storage.objects não remove o arquivo físico). Rode também:
--   node scripts/limpar-storage.mjs            (pré-visualização)
--   node scripts/limpar-storage.mjs --confirmar
--
-- COMO USAR (SQL Editor do Supabase):
--   1. Rode só a PARTE 1 e confira as contagens.
--   2. Faça backup se houver qualquer dúvida (Database > Backups, ou
--      exporte as tabelas). Não há desfazer depois do commit.
--   3. Troque 'NAO' por 'APAGAR' na PARTE 2 e rode o script inteiro.

-- ============================================================
-- PARTE 1 — Pré-visualização (somente leitura)
-- ============================================================
select 'products' as tabela, count(*) as registros from public.products
union all select 'product_variants', count(*) from public.product_variants
union all select 'product_photos', count(*) from public.product_photos
union all select 'sales', count(*) from public.sales
union all select 'sale_items', count(*) from public.sale_items
union all select 'finance_entries', count(*) from public.finance_entries
union all select 'stores (mantidas)', count(*) from public.stores
union all select 'profiles (mantidos)', count(*) from public.profiles;

-- ============================================================
-- PARTE 2 — Limpeza (só executa com a confirmação trocada)
-- ============================================================
do $$
declare
  confirmacao text := 'NAO'; -- <<< troque para 'APAGAR' para executar
begin
  if confirmacao <> 'APAGAR' then
    raise notice 'Limpeza NÃO executada: troque confirmacao para APAGAR.';
    return;
  end if;

  -- Ordem respeitando as chaves estrangeiras.
  delete from public.sale_items;
  delete from public.finance_entries;
  delete from public.sales;
  delete from public.product_photos;
  delete from public.product_variants;
  delete from public.products;

  raise notice 'Dados de teste apagados. Usuários, lojas e logos mantidos.';
end $$;

-- ============================================================
-- PARTE 3 — Conferência (tudo zerado, lojas/usuários intactos)
-- ============================================================
select 'products' as tabela, count(*) as registros from public.products
union all select 'sales', count(*) from public.sales
union all select 'finance_entries', count(*) from public.finance_entries
union all select 'product_photos', count(*) from public.product_photos
union all select 'stores (mantidas)', count(*) from public.stores
union all select 'profiles (mantidos)', count(*) from public.profiles;

-- ============================================================
-- PARTE 4 — Remover o usuário de teste e as lojas dele
-- ============================================================
-- Apaga: lojas cujo dono é o usuário de teste (com produtos, vendas,
-- financeiro e fotos dessas lojas, em cascata), os vínculos dele como
-- membro em outras lojas, o perfil e o login (auth.users).
-- NÃO apaga lojas de outros usuários.
-- Antes de rodar, limpe o Storage incluindo as logos:
--   node scripts/limpar-storage.mjs --confirmar
-- (o script limpa product-photos e store-logos; use --manter-logos
--  apenas se quiser preservar as logos das lojas restantes.)

-- Pré-visualização: confira se é mesmo o usuário/lojas de teste.
select p.email, s.name as loja
from public.profiles p
left join public.stores s on s.owner_id = p.id
where p.email = 'teste@exemplo.com'; -- <<< e-mail do usuário de teste

do $$
declare
  email_teste text := 'teste@exemplo.com'; -- <<< e-mail do usuário de teste
  confirmacao text := 'NAO'; -- <<< troque para 'APAGAR' para executar
  usuario_id uuid;
begin
  if confirmacao <> 'APAGAR' then
    raise notice 'Remoção do usuário de teste NÃO executada: troque confirmacao para APAGAR.';
    return;
  end if;

  select id into usuario_id from public.profiles where email = email_teste;
  if usuario_id is null then
    raise notice 'Nenhum usuário com o e-mail %. Nada foi apagado.', email_teste;
    return;
  end if;

  -- Vendas/financeiro do usuário (user_id sem cascata) e das lojas dele.
  delete from public.sale_items
   where sale_id in (
     select id from public.sales
      where user_id = usuario_id
         or store_id in (select id from public.stores where owner_id = usuario_id)
   );
  delete from public.finance_entries
   where user_id = usuario_id
      or store_id in (select id from public.stores where owner_id = usuario_id);
  delete from public.sales
   where user_id = usuario_id
      or store_id in (select id from public.stores where owner_id = usuario_id);

  -- Lojas dele: produtos, variações, fotos e vínculos caem em cascata.
  delete from public.stores where owner_id = usuario_id;

  -- Vínculos dele como membro em lojas de outros, perfil e login.
  delete from public.store_members where user_id = usuario_id;
  delete from auth.users where id = usuario_id; -- profiles cai em cascata

  raise notice 'Usuário de teste % e suas lojas removidos.', email_teste;
end $$;

-- Conferência: o usuário de teste some; os demais permanecem.
select email from public.profiles order by email;
select name as lojas_restantes from public.stores order by name;
