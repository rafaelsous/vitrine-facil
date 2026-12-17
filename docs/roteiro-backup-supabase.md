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

## 2. Conferência rápida

- Os 3 arquivos `.sql` existem e têm tamanho maior que zero.
- Mantenha pelo menos as 4 últimas semanas; apague as mais antigas.

## 3. Restaurar (só em emergência)

1. Criar projeto novo no Supabase e linkar a CLI nele.
2. Aplicar `roles.sql`, `schema.sql` e `data.sql` nessa ordem
   (SQL Editor ou `psql` com a connection string do painel).
3. Atualizar a URL/chave publicável no `.env`/EAS e gerar novo APK.
