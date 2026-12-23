# Roteiro de backup semanal — Vitrine Fácil (Supabase)

Rode na raiz do projeto, no seu terminal. Nenhuma senha ou chave vai para o chat,
para o `.env` do app ou para commit. Guarde a pasta de backup fora do projeto
(ex.: nuvem pessoal ou HD externo), nunca dentro do repositório.

## 1. Banco de dados (estrutura + dados)

```powershell
$data = Get-Date -Format "yyyy-MM-dd"
New-Item -ItemType Directory -Force "C:\Backups\vitrine-facil\$data"
npx supabase db dump --remote --role-only -f "C:\Backups\vitrine-facil\$data\roles.sql"
npx supabase db dump --remote -f "C:\Backups\vitrine-facil\$data\schema.sql"
npx supabase db dump --remote --data-only --use-copy -f "C:\Backups\vitrine-facil\$data\data.sql"
```

Se a CLI pedir a senha do banco, digite só no terminal.

## 2. Imagens (fotos dos produtos e logo da loja)

O dump do banco **não** inclui os arquivos do Storage. Sem esta etapa, uma
restauração traz os produtos, mas sem as fotos e sem a logo. A CLI do
Supabase não copia do projeto remoto para o computador
(`storage cp` retorna "Unsupported operation"), por isso a cópia é feita
pelo script do projeto, na mesma pasta da semana:

```powershell
$env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<chave secret/service_role do painel>"
node scripts/backup-storage.mjs "C:\Backups\vitrine-facil\$data"
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
```

A chave fica só no terminal: nunca no `.env` do app, nunca em commit,
nunca no chat. O script baixa os buckets `product-photos`, `store-logos` e
`catalog-photos` (cópias públicas do catálogo por link; sem a migration
0011 ele avisa e pula esse bucket) mantendo os caminhos originais,
dentro da pasta da semana.

## 3. Conferência rápida

- Os 3 arquivos `.sql` existem e têm tamanho maior que zero.
- As pastas `product-photos`, `store-logos` e `catalog-photos` (esta só
  após a migration 0011) existem na pasta da semana,
  com as fotos/logos dentro (se a loja ainda não tiver foto nenhuma, o
  script avisa 0 arquivos).
- Mantenha pelo menos as 4 últimas semanas; apague as mais antigas.

## 4. Restaurar (só em emergência)

1. Criar projeto novo no Supabase e linkar a CLI nele.
2. Aplicar `roles.sql`, `schema.sql` e `data.sql` nessa ordem
   (SQL Editor ou `psql` com a connection string do painel).
3. Recriar os buckets `product-photos`, `store-logos` e `catalog-photos`
   (as migrations já
   criam) e subir os arquivos das pastas de mesmo nome mantendo os
   caminhos — é o caminho que o banco guarda para cada foto/logo.
4. Atualizar a URL/chave publicável no `.env`/EAS e gerar novo APK.
