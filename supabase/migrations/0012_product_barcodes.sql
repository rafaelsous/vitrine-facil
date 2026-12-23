-- Vitrine Fácil — código de barras (Fase 3a).
-- Requer as migrations anteriores aplicadas (0005 cria product_variants).
--
-- Código OPCIONAL nos dois níveis: produto e variante (tamanho).
-- Código de fábrica de roupa/calçado identifica modelo+cor+tamanho
-- (variante); muito item de revenda tem um código só (produto). Na
-- leitura o app procura primeiro na variante, depois no produto.
--
-- Unicidade por loja em cada tabela (sem diferenciar maiúsculas).
-- Duplicidade cruzada produto x variante o índice não cruza: o app
-- avisa no cadastro nomeando o produto conflitante.
--
-- Compatibilidade: esta migration pode ser aplicada antes do app novo
-- (colunas novas nascem vazias e o app antigo as ignora). O app novo
-- sem a migration funciona: o campo de código avisa que falta aplicar
-- e o restante do cadastro/venda segue normal.
--
-- O catálogo público (get_public_catalog, migration 0011) NÃO expõe
-- código de barras: é dado operacional interno da loja.

begin;

alter table public.products
  add column if not exists barcode text
    check (
      barcode is null
      or (length(barcode) between 4 and 64 and barcode !~ '\s')
    );

alter table public.product_variants
  add column if not exists barcode text
    check (
      barcode is null
      or (length(barcode) between 4 and 64 and barcode !~ '\s')
    );

-- Um código por loja em cada nível. Parcial: produto sem código
-- (null) não colide com ninguém.
create unique index if not exists products_store_barcode_uidx
  on public.products (store_id, lower(barcode))
  where barcode is not null;

create unique index if not exists product_variants_store_barcode_uidx
  on public.product_variants (store_id, lower(barcode))
  where barcode is not null;

commit;
