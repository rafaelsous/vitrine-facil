# Vitrine Fácil

Aplicativo mobile para uma microempresa (MEI) do comércio de roupas, calçados,
bolsas e variedades gerenciar produtos, estoque, vendas e movimentações
financeiras pelo celular.

O projeto foi desenvolvido como atividade extensionista de transformação
digital: uma solução de baixo custo e replicável para pequenos comércios,
validada com uma loja real como caso-piloto.

## Funcionalidades

- **Conta e lojas**: cadastro e login com e-mail e senha, recuperação de
  senha, múltiplas lojas vinculadas ao mesmo usuário, logo da loja
  (opcional, com recorte quadrado) e tema claro/escuro.
- **Início**: saldo do mês (entradas − saídas), itens em estoque, produtos
  com estoque baixo e acesso rápido às principais ações.
- **Produtos**: cadastro, edição e exclusão, com categoria, cor, preço de
  venda e custo (com formatação monetária enquanto digita) e **vários
  tamanhos no mesmo produto** — um popup mostra as variações da categoria
  (ex.: PP–XG e numerações para roupas, 33–45 para calçados) para informar
  a quantidade de cada uma e o limite de alerta de estoque baixo
  (campo "Alertar estoque baixo quando restarem", padrão 3, 0 desativa);
  **até 5 fotos por produto** (galeria ou câmera; a primeira é a foto
  principal, exibida como miniatura nas listas de Produtos e Vendas;
  imagens são comprimidas antes do envio e ficam no bucket privado
  `product-photos` do Supabase Storage, no caminho
  `{loja}/{produto}/...`, acessíveis só aos membros da loja);
  tocar num produto abre a **tela de detalhes** (fotos grandes, que
  abrem em visualizador de tela cheia em carrossel com setas e
  deslizar, preço,
  custo, margem, estoque por tamanho e alerta), onde ficam as ações de
  editar e excluir; busca sem diferenciar acentos, filtro por
  **Todos / Estoque baixo / Esgotados** (com contagem) e alertas de
  estoque baixo/esgotado.
- **Vendas**: busca e filtro por categoria, seleção de produto e do
  tamanho vendido (quando o produto tem variações), quantidade
  com botões −/+, forma de pagamento (Pix, Dinheiro, Cartão ou Fiado),
  total sempre visível e histórico; tocar numa venda abre a **tela de
  detalhes da venda** (produto, tamanho, quantidade, preço unitário,
  pagamento, data/hora e total), onde ficam editar e excluir. Registrar uma
  venda baixa o estoque e lança a receita no financeiro automaticamente.
- **Financeiro**: saldo, entradas e saídas do mês, filtros cumulativos
  por período (data inicial e final em dd/MM/yyyy, com calendário nativo
  do `@react-native-community/datetimepicker`, só data sem hora) e por
  tipo de movimentação (Entradas/Saídas; nenhum marcado traz os dois
  tipos, sempre respeitando o período) — a lista mostra só o que
  coincide com os filtros ativos e um rodapé "Resumo dos resultados"
  fecha a lista com quantidade exibida, entradas, saídas e saldo, lançamento manual de despesas e outras entradas,
  edição e exclusão. Receitas vinculadas a
  vendas só são alteradas editando a própria venda, para não dessincronizar.
- **Experiência**: skeleton loaders, indicador bloqueante durante
  processamentos, pull-to-refresh, mensagens de erro em linguagem simples,
  validação com erro no próprio campo, notificações toast próprias
  (`src/components/Toast.tsx`, seguindo o tema claro/escuro, com ícone e
  cor por tipo: sucesso, informação, atenção e erro) e valores no
  formato brasileiro
  (ex.: `1.234,56`).

## Acessibilidade e design

- Cores centralizadas em `src/theme.ts`, com contraste mínimo de 4,5:1
  (WCAG AA) para textos nos temas claro e escuro. No tema claro, o fundo
  é visivelmente mais escuro que os cartões e as bordas de cartões,
  campos e chips têm pelo menos ~3:1, para os limites ficarem claros;
  estados desabilitados/esgotados usam cores próprias em vez de
  transparência forte, que derrubava o contraste do texto.
- Fonte do sistema (Roboto no Android), respeitando o tamanho de fonte
  configurado no aparelho; textos principais a partir de 14–16px.
- Alvos de toque de pelo menos 44px, rótulos para leitores de tela,
  estados selecionado/desabilitado anunciados e informações nunca
  transmitidas só pela cor (estoque baixo e esgotado têm ícone e texto).
- Ícones vetoriais Lucide; direção visual inspirada em dashboards de
  inventário e vendas (referências de Dribbble/Figma apenas como
  inspiração, sem cópia de assets).

## Tecnologias

- Expo SDK 58 + React Native 0.88 + React 19
- TypeScript (strict), NativeWind (Tailwind), React Navigation
- Supabase: Auth, Postgres com Row Level Security, Storage para logos
- AsyncStorage apenas para sessão do Supabase e preferências (tema/loja ativa)
- ESLint e Prettier para padronização do código

## Estrutura do projeto

```text
App.tsx                  Navegação por abas e tema
src/
  components/            Componentes reutilizáveis (um por arquivo)
  lib/                   Supabase, logo, formatação e utilitários
  screens/               Início, Produtos, Vendas, Financeiro, Conta, Login
  store/AppStore.tsx     Estado global e operações com o Supabase
  theme.ts               Tokens de cor dos temas claro/escuro
supabase/
  migrations/            Schema, policies e funções do banco (0001 a 0007)
  seed.sql               Dados de demonstração (somente desenvolvimento)
```

> A pasta `src/db/` e os arquivos `drizzle*` são da fase inicial com banco
> local e **não são usados** pelo aplicativo atual, que usa o Supabase.

## Como executar

Pré-requisitos: Node.js LTS, um projeto no [Supabase](https://supabase.com)
e o aplicativo Expo Go no celular (ou um emulador Android).

### 1. Banco de dados (Supabase)

No SQL Editor do seu projeto Supabase, execute as migrations **nesta ordem**:

| Ordem | Arquivo                              | O que faz                                                                         |
| ----- | ------------------------------------ | --------------------------------------------------------------------------------- |
| 1     | `0001_vitrine_facil.sql`             | Tabelas, perfil automático no cadastro e RLS                                      |
| 2     | `0002_sale_finance_link.sql`         | Vínculo entre venda e lançamento financeiro                                       |
| 3     | `0003_store_logos.sql`               | Bucket privado e policies das logos                                               |
| 4     | `0004_security_and_integrity.sql`    | Isolamento entre lojas, papéis, constraints e funções transacionais de venda/loja |
| 5     | `0005_product_variants.sql`          | Variações/tamanhos por produto, com estoque próprio e venda por tamanho           |
| 6     | `0006_product_photos.sql`            | Fotos de produto: tabela `product_photos` e bucket privado `product-photos`       |
| 7     | `0007_product_photos_policy_fix.sql` | Corrige as policies de insert das fotos (upload recusado por RLS)                 |

A migration `0006` (fotos) pode ser aplicada a qualquer momento antes de
usar as fotos; sem ela o app funciona normalmente, apenas sem fotos.
As migrations `0004` e `0005` devem ser aplicadas junto com a versão
atual do app: versões antigas escreviam direto nas tabelas de vendas, o
que as novas policies não permitem, e o cadastro de produto atual usa a
função `save_product` da `0005`. Produtos antigos com tamanho viram
automaticamente uma variação com o estoque que já tinham.

### 2. Variáveis de ambiente

Copie `.env.example` para `.env` e preencha com a URL e a chave
**publicável** do seu projeto (Supabase → Project Settings → API):

```bash
EXPO_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sua-chave-publicavel
```

Nunca coloque no app a chave `service_role` nem a senha do PostgreSQL.

### 3. Instalar e iniciar

```bash
npm ci
npm start
```

Escaneie o QR Code com o Expo Go ou pressione `a` para abrir no emulador
Android. No primeiro acesso, crie o usuário e a loja pelo próprio app.

### Dados de demonstração (opcional)

Depois de criar um usuário no app, `supabase/seed.sql` insere produtos,
vendas e movimentações de exemplo. **Use apenas em desenvolvimento**: o
seed usa o primeiro usuário/loja do banco e não deve ser executado no
projeto com dados reais da loja.

## Segurança e integridade dos dados

- Row Level Security em todas as tabelas: cada usuário só acessa lojas das
  quais é membro; ninguém consegue se adicionar a uma loja alheia e só o
  dono exclui a loja ou gerencia membros. Papéis: `owner` e `member`
  escrevem, `viewer` só lê.
- Vendas são registradas pelas funções transacionais `create_sale`,
  `update_sale` e `delete_sale` no Postgres: venda, item, baixa de estoque
  e receita acontecem juntos ou não acontecem. A baixa de estoque é
  atômica e recusa venda sem estoque; cada tentativa de venda tem um
  identificador único, então toque duplicado não duplica a venda.
- Loja e vínculo do dono são criados juntos pela função `create_store`.
- Produto e suas variações são salvos juntos pela função `save_product`;
  `products.stock` é o total (soma das variações) e a venda baixa o
  estoque do tamanho vendido e o total, na mesma transação.
- Constraints no banco impedem preço/estoque/quantidade/valores inválidos,
  e triggers impedem mover registros entre lojas ou vincular produto de
  outra loja a uma venda.
- Logos ficam em bucket privado (somente JPEG, até 1 MB), acessíveis por
  URL assinada apenas para membros da loja.

## Scripts

```bash
npm start           # inicia o Expo
npm run android     # inicia e abre no Android
npm run typecheck   # verificação de tipos (TypeScript)
npm run lint        # ESLint
npm run lint:sonar  # regras SonarJS (as mesmas do SonarLint) em .ts/.tsx
npm run format      # formata com Prettier
npm run format:check
npm test            # testes automatizados (Jest + Testing Library)
npm run test:watch  # testes em modo observação
npm run test:coverage
```

## Build de produção (EAS)

O projeto usa EAS Build/Workflows. Perfis em `eas.json`: `development`
(dev client, distribuição interna), `preview` (APK interno para testar
no aparelho) e `production` (AAB para a Play Store, com incremento
automático de versão). O workflow
`.eas/workflows/create-production-builds.yml` gera **apenas o Android**:
o build iOS de produção exige conta Apple Developer paga e credenciais
configuradas uma vez, interativamente, com
`eas credentials:configure-build -p ios -e production`; sem isso o job
iOS falha com "Credentials are not set up" (workflows rodam sem
interação e não conseguem criar/validar o certificado de distribuição).

Antes do primeiro build de produção:

1. Configure as credenciais Android (a EAS gera e guarda a keystore):
   `npx eas-cli@latest credentials:configure-build -p android -e production`
2. Cadastre as variáveis do Supabase no ambiente `production` da EAS —
   sem elas o app publicado abre sem conectar ao backend. A chave
   publicável pode ficar como texto simples; nunca cadastre a
   `service_role` nem a senha do banco:

   ```bash
   npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://SEU-PROJETO.supabase.co --environment production --visibility plaintext
   npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_KEY --value SUA_CHAVE_PUBLICAVEL --environment production --visibility plaintext
   ```

3. Rode o workflow:
   `npx eas-cli@latest workflow:run create-production-builds.yml`

A splash screen (`assets/splash-icon.png`, via plugin
`expo-splash-screen` no `app.json`) mostra o ícone da vitrine e o nome
"Vitrine Fácil" centralizados sobre o fundo violeta da marca, nos temas
claro e escuro. A imagem é quadrada com margens generosas e largura de
260dp porque o Android 12+ recorta a splash numa máscara circular —
imagem larga demais corta as pontas do nome. Ela só aparece em build
nativo (dev client/preview/production); no Expo Go, a splash é a do
próprio Expo Go.

Para instalar e testar no aparelho antes de publicar, gere o APK do
perfil `preview`: `npx eas-cli@latest build -p android --profile preview`
(lembre de cadastrar as variáveis também no ambiente `preview`).

## Atualizando dependências

Prefira o instalador do Expo para manter as versões compatíveis com o SDK:

```bash
npx expo install nome-do-pacote
```

Se o app passar a falhar ao iniciar depois de atualizar dependências
(especialmente com o projeto dentro do OneDrive, que pode corromper links
do `node_modules`), recrie as dependências a partir do lockfile:

```powershell
Remove-Item -LiteralPath .\node_modules -Recurse -Force
npm ci
npx expo start -c
```

Evite `npm audit fix --force`, que pode instalar versões incompatíveis.
Manter o projeto fora de pastas sincronizadas (ex.: `C:\Projetos\vitrinefacil`)
evita esse problema.

## Problemas comuns

- **Fotos do produto não enviam** ("produto salvo, mas nem todas as
  fotos"): o aviso mostra o motivo técnico. `Bucket not found` ou erro
  citando `product_photos` indicam que a migration
  `0006_product_photos.sql` ainda não foi aplicada no Supabase — aplique
  no SQL Editor e edite o produto para enviar as fotos de novo.
  `new row violates row-level security policy` indica policy recusando o
  upload: aplique a migration `0007_product_photos_policy_fix.sql`.

- **Toast quebrado/sem ícone ou erro "InteractionManager has been
  removed"**: a biblioteca `expo-react-native-toastify` foi removida do
  projeto — ela dependia do `react-native-modal` (API removida do React
  Native 0.88) e de fonte de ícones que não carrega no Expo Go. As
  notificações são próprias (`src/lib/toast.ts` +
  `src/components/Toast.tsx`, ícones Lucide). Depois de atualizar,
  rode `npm ci` e reinicie com `npx expo start -c`.

- **Tela de erro no Expo Go ao abrir**: confirme que as migrations 0001–0006
  foram aplicadas, que o `.env` está preenchido e reinicie com
  `npx expo start -c`.
- **“O aplicativo ainda não foi conectado ao servidor”**: faltam as
  variáveis `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_KEY` no `.env`.
- **Cadastro pede confirmação de e-mail**: é a configuração de Auth do
  Supabase; confirme o e-mail recebido (verifique o spam) ou desative a
  confirmação em Authentication → Providers → Email durante os testes.
- **Teclado sobrepondo campos**: os formulários rolam, arrastar a tela fecha
  o teclado e o botão voltar do Android também; se persistir em um aparelho
  específico, registre modelo e tamanho de fonte do sistema para reproduzir.
- **Rolagem travando no meio do gesto**: não envolva telas roláveis em
  `TouchableWithoutFeedback`/`Pressable` de tela inteira nem aninhe
  `FlatList` dentro de outra lista — os dois disputam o gesto com a rolagem.
  A estrutura em `src/components/Screen.tsx` já evita isso, o
  pull-to-refresh não usa o overlay bloqueante e atualizações simultâneas
  (realtime/voltar ao app) são agrupadas para não trocar os dados da lista
  durante o gesto. Se voltar a travar, anote a tela, se o teclado estava
  aberto e se foi logo após puxar para atualizar.

### Home presa no carregamento (skeleton infinito)

Se a carga dos dados da loja falhar (sem internet, variável do Supabase
ausente no ambiente do build ou migration pendente), a Home mostra um
aviso com "Tentar novamente" em vez de ficar no skeleton. Confira as
variáveis `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_KEY` no
ambiente EAS do perfil usado e se as migrations foram aplicadas.

### Build local no Windows: "Filename longer than 260 characters"

O Ninja/CMake 3.22.1 (padrão do AGP) falha com caminhos longos nos
objetos do codegen. O projeto já força o CMake 3.31.6 via plugin local
`plugins/with-cmake-version.js` (instale essa versão no Android SDK) e
não usa mais `react-native-gesture-handler`/`reanimated`, cujos
caminhos eram os mais longos. Também ajuda habilitar caminhos longos
no Windows (`LongPathsEnabled=1` no registro, como administrador,
reiniciando depois) e manter o projeto num caminho curto (ex.: `C:\vf`).
Após mudar algo nativo, rode `npx expo prebuild --platform android
--clean` antes do `gradlew.bat assembleRelease`.

## Preparar para uso real (limpar dados de teste)

Quando os testes acabarem e a loja for usar de verdade, limpe os dados
de teste mantendo usuário, loja e logo:

1. **Backup primeiro** se houver qualquer dúvida (Supabase → Database →
   Backups). A limpeza não tem desfazer.
2. **Storage** (fotos de produto e logos): defina `SUPABASE_URL` e
   `SUPABASE_SERVICE_ROLE_KEY` só no terminal (nunca no `.env` do app) e
   rode `node scripts/limpar-storage.mjs` para pré-visualizar; depois
   `node scripts/limpar-storage.mjs --confirmar` para apagar fotos e
   logos. Use `--manter-logos` apenas se quiser preservar as logos.
3. **Banco**: no SQL Editor, rode a Parte 1 de
   `supabase/scripts/limpar-dados-de-teste.sql` e confira as contagens;
   troque a confirmação para `'APAGAR'` e rode o script inteiro. Ele
   apaga produtos, variações, fotos (registros), vendas e financeiro,
   mantendo usuários, lojas, vínculos e logo. A Parte 4 do mesmo
   script remove também o **usuário de teste e as lojas dele** (informe
   o e-mail dele no script e confirme com `'APAGAR'`), sem tocar nas
   lojas dos demais usuários.
4. Abra o app logado e confira: Home zerada, sem produtos/vendas, loja
   e logo intactas. Limpe a variável com a chave service_role do
   terminal ao terminar.

## Limitações conhecidas

- Cada venda tem um único produto (quantidade variável); venda com vários
  itens diferentes ainda não é suportada.
- Sem modo offline: é preciso conexão para consultar e registrar dados.
- Não emite nota fiscal nem integra meios de pagamento; a forma de
  pagamento é apenas um registro.
- Produto que já foi vendido não pode ser excluído (histórico preservado);
  ajuste o estoque para zero para tirá-lo de circulação.
- Os testes automatizados (`src/__tests__/`, Jest + React Native Testing
  Library) cobrem formatação/validação de valores, formulário de produto,
  estoque baixo/esgotado, filtro financeiro por período, e-mail, toast,
  componentes básicos e contraste do tema claro; o CI
  (`.github/workflows/ci.yml`) roda typecheck, lint, Sonar, Prettier e
  testes a cada push/pull request. Fluxos com Supabase e gestos no
  aparelho continuam dependendo de teste manual.
