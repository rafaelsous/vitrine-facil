# Vitrine Fácil

[![CI](https://github.com/rafaelsous/vitrine-facil/actions/workflows/ci.yml/badge.svg)](https://github.com/rafaelsous/vitrine-facil/actions/workflows/ci.yml)

Aplicativo mobile para uma microempresa (MEI) do comércio de roupas, calçados,
bolsas e variedades gerenciar produtos, estoque, vendas e movimentações
financeiras pelo celular.

O projeto foi desenvolvido como atividade extensionista de transformação
digital: uma solução de baixo custo e replicável para pequenos comércios,
validada com uma loja real como caso-piloto.

## Planos (Fase 4, nosso lado)

Plano gravado na loja (`stores.plan`, migration `0015`), ainda sem
cobrança — a Play Billing entra depois da produção e só confirma o
plano. **Gratuito:** 1 loja, 20 produtos, 1 foto por produto, estoque
e variações, vendas/clientes/a prazo completos, financeiro com o
resumo do mês (sem filtros nem lançamento manual) e 10
compartilhamentos com foto no WhatsApp por mês (contador visível;
depois vai só o texto). **Pro:** tudo ilimitado, 5 fotos, catálogo por
link, código de barras e etiqueta, exportação CSV, recibo em PDF,
investido em mercadorias, financeiro completo e várias lojas. Lojas
existentes viraram Pro na migration para ninguém perder o que já usa;
lojas novas nascem Pro durante o teste fechado (migration `0016`, para o testador não bater nos limites sem caminho para assinar; quando produção e cobrança entrarem, uma migration curta volta o padrão para gratuito e os testadores permanecem Pro). Quem já tem mais que o limite não perde
nada — só não cadastra além dele. Sem a `0015`, o app trata a loja
como Pro (nada trava) até a migration ser aplicada. Recurso do Pro
não vira textão nem erro: fica no lugar dele, com aparência
desativada e selo violeta **PRO** (cadeado); tocar abre uma folha
curta padronizada (folha inferior em modal na raiz, overlay escuro
cobrindo a tela inteira inclusive a barra de status, com ícones
claros, mesma altura e margens em todas as telas, altura do
conteúdo sem rolagem e botão sempre visível;
sair da tela fecha e voltar não reabre) com uma frase do benefício
e os benefícios em tópicos. Na Conta, seção com selo PRO (catálogo,
exportação) abre essa folha direto no toque do título, sem expandir
dropdown nem segunda indicação dentro. O
investido no gratuito aparece com valores borrados e selo, sem
quebrar o layout da Home; limites têm barrinha discreta ("14 de 20
produtos", compartilhamentos com foto do mês).

## Funcionalidades

As telas de lista (Produtos, Vendas, Clientes e Financeiro) seguem o
mesmo padrão: **cabeçalho fixo** no topo (título, busca e filtros nunca
rolam para fora da tela), **só a lista rola** abaixo dele, com
paginação incremental de 20 em 20 ao rolar, e a **ação primária de
criar sempre na barra fixa inferior**, acima da tab bar e alcançável
com o polegar (Novo produto, Registrar nova venda, Novo cliente,

- Despesa/+ Entrada). No formulário de cadastro/edição, a mesma barra
  inferior vira Salvar/Cancelar. A contagem "Exibindo X de Y" fica no
  cabeçalho fixo, visível sem rolar até o fim da lista (no fim só resta
  o botão "Carregar mais"). Formulário aberto não sobrevive à troca de
  aba: ao voltar, a tela aparece na lista. Todo par de ações de
  confirmação (Salvar/Cancelar, Confirmar/Cancelar, Editar/Excluir,
  popup de confirmação) fica lado a lado, nunca empilhado. No
  Financeiro, o resumo do mês é uma faixa compacta, os filtros vêm
  recolhidos pelo título "Filtros" (com o filtro ativo resumido ao lado)
  e o resumo dos resultados filtrados fica em faixa fixa entre a lista
  e a barra de ação, sempre visível sem cobrir movimentações. As peças
  compartilhadas do padrão (busca, contagem, barra inferior,
  pull-to-refresh, fechar ao trocar de aba) ficam em
  `src/components/ListScreen.tsx`; o par de botões, em
  `src/components/Button.tsx` (`ActionButtonPair`); e a seção
  recolhível pelo título, em `src/components/CollapsibleSection.tsx`.
  Seção recolhível deixada aberta também não sobrevive à troca de
  aba: ao sair da tela ela fecha e, ao voltar, aparece fechada no
  padrão — vale para exportar, catálogo, filtros do Financeiro e
  qualquer seção futura, sem cada tela precisar lembrar disso. O
  mesmo vale para busca e filtros: ao trocar de aba, a busca de
  Produtos, Vendas e Clientes limpa, o filtro de estoque volta para
  "Todos" e os filtros de período/tipo do Financeiro zeram, para a
  tela reabrir mostrando tudo, sem filtro esquecido escondendo
  itens. Seletores em modal (cliente da venda, produtos da venda)
  já reabrem limpos a cada abertura.

* **Conta e lojas**: cadastro e login com e-mail e senha, recuperação de
  senha, múltiplas lojas vinculadas ao mesmo usuário, logo da loja
  (opcional, com recorte quadrado) e tema dinâmico: por padrão acompanha o tema do dispositivo (claro/escuro, reagindo à troca no sistema), e na aba Conta, na seção Aparência, um botão único alterna entre claro, escuro e automático (ícone de sol, lua ou contraste, mostrando o estado atual). A aba Conta é organizada em seções: Conta, Aparência, Lojas vinculadas, Catálogo por link, Exportar dados da loja e Ajuda — as duas últimas recolhíveis pelo título e ocultas por padrão, para não ocupar a tela de quem só passou pela Conta.
* **Início**: saldo do mês (entradas − saídas), com **olho no cabeçalho
  para ocultar os valores monetários** da tela (saldo, entradas/saídas,
  total a receber e investido/potencial viram `R$ ••••`; a preferência
  fica salva no aparelho), **card "Total a receber"**
  (soma das vendas a prazo em aberto, com destaque dos vencidos; toque abre as
  Vendas), **card "Investido em mercadorias"** (custo × estoque por
  variação, com o valor potencial de venda ao lado; produto sem custo
  informado fica fora do investido e o card avisa; toque abre os
  Produtos, onde o mesmo resumo aparece no cabeçalho fixo), itens em
  estoque, produtos com estoque baixo e acesso rápido.
* **Produtos**: cadastro, edição e exclusão, com categoria, cor, preço de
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
  editar e excluir; nos detalhes também fica **Compartilhar no
  WhatsApp**: abre um editor com texto pronto e editável (nome, preço e
  tamanhos com estoque — ajuste para promoção/época do ano) e envia com
  a foto principal anexada (sem foto, só o texto); o contato é escolhido
  dentro do WhatsApp. Como usa a biblioteca nativa `react-native-share`,
  o envio direto com foto só funciona em APK gerado após `prebuild`; no
  Expo Go o app abre normalmente e o compartilhamento cai para a folha
  do sistema, só com o texto (o módulo nativo é carregado tardiamente,
  nunca no import do topo, senão o Expo Go nem abre; e a detecção é
  antes de chamar — `executionEnvironment` + `TurboModuleRegistry.get`
  em `src/lib/nativeShare.ts` — porque o `require` tardio sozinho
  carrega o JS e quem lança o Invariant `RNShare` é a chamada nativa);
  busca sem diferenciar acentos, filtro por
  **Todos / Estoque baixo / Esgotados** (com contagem) e alertas de
  estoque baixo/esgotado.
* **Clientes**: cadastro com nome, telefone/WhatsApp (com máscara) e
  observações; busca por nome/telefone; cada cliente mostra o resumo do
  histórico (nº de compras, total comprado, categoria que mais compra) e
  quanto tem a receber a prazo. Tocar num cliente abre a **tela de
  detalhes** (mesmo formato de produto e venda), com telefone,
  observações, histórico resumido, últimas compras e as ações de
  editar/excluir no rodapé.
* **Vendas**: abre só com a **listagem de vendas** (busca por produto,
  cliente ou pagamento, selo da venda a prazo A receber / Parcial / Vencido /
  Pago e paginação ao rolar). O botão fixo **Registrar nova venda**, na
  parte inferior, abre a tela própria de registro
  (`src/components/SaleFormModal.tsx`) com busca e filtro por categoria e
  **carrinho de itens**: tocar num produto adiciona 1 unidade (com o
  primeiro tamanho com estoque, quando tem variações; tocar de novo
  incrementa), e na seção **Itens da venda** dá para trocar o tamanho,
  ajustar a quantidade com botões −/+ e remover itens — uma venda pode
  ter **vários produtos**. Também pede **cliente obrigatório em toda
  venda** (com busca e cadastro rápido sem sair da venda, para manter o
  histórico de compras), **data da venda** (padrão hoje, sem data
  futura — dá para lançar uma venda antiga esquecida, e o lançamento
  financeiro acompanha esse dia, então Home e Financeiro refletem o
  mês da venda; a lista ordena pela data da venda), forma de pagamento
  (Pix, Dinheiro, Cartão ou A prazo) e total sempre visível no rodapé. O valor gravado
  dessa forma de pagamento continua "Fiado" no banco; "A prazo" é só o
  rótulo exibido na tela, no recibo e no CSV. Ao
  confirmar, volta para a listagem já mostrando a nova venda no topo
  (venda com data antiga entra na posição dela na lista); editar uma
  venda abre a mesma tela preenchida, inclusive a data. Na venda **a prazo**, a
  venda pede a **data de vencimento** (padrão +30 dias da data da
  venda, nunca antes de hoje; vencimento no passado é recusado no app
  e no banco — na edição de uma venda a prazo antiga já vencida, manter o
  vencimento original é permitido, trocar para outra data passada
  não) e **não lança receita na hora**: nos detalhes da
  venda dá para **registrar pagamento parcial ou total**, e cada
  pagamento lança a receita no Financeiro e baixa o saldo. Nas demais
  formas, a receita entra na hora. Tocar numa venda abre a **tela de
  detalhes da venda** (produto, cliente, tamanho, quantidade, preço
  unitário, pagamento, data/hora, total e, na venda a prazo, vencimento, já pago,
  saldo e pagamentos, com a lista de itens da venda), onde ficam editar,
  excluir e registrar pagamento. Nos detalhes também fica
  **Compartilhar recibo em PDF**: gera o recibo da venda (loja, data,
  cliente, itens com tamanho/quantidade/preço, total, forma de
  pagamento e, na venda a prazo, vencimento, valor pago e saldo) com
  `expo-print` e abre a folha de compartilhamento do sistema
  (`expo-sharing`) para enviar por WhatsApp ou outro app; falha ao
  gerar/compartilhar mostra o motivo em português na própria tela.
  Nenhuma etapa trava em carregamento infinito: gerar o PDF/gravar o
  CSV e abrir a folha têm timeout nomeando a etapa que demorou, e se
  a promessa nativa do compartilhamento não assentar depois que o
  usuário volta da folha, o botão é liberado mesmo assim. O PDF é
  gerado em base64 e regravado no cache do projeto antes de
  compartilhar: no Expo Go o arquivo do `expo-print` fica fora do
  sandbox da experiência e o `expo-sharing` o recusa ("Not allowed
  to read file under given URL"); o CSV já nasce no cache do
  projeto. Se o `expo-sharing` rejeitar (ex.: compartilhamento
  anterior travado no módulo nativo), a reserva é o
  `react-native-share` no build instalado (o
  `shareAsync` do Android só resolve ao fechar a folha e há relatos
  de ele nunca assentar).
  Venda com pagamentos registrados não pode ser editada: tocar em
  "Editar venda" nesses casos mostra o motivo em vez de abrir o
  formulário, e erro ao salvar uma venda aparece em aviso na própria
  tela do formulário, que continua aberta para corrigir. Registrar uma
  venda baixa o estoque automaticamente. Vendas antigas sem cliente
  aparecem como "Sem cliente"; ao editá-las, é preciso selecionar um.
* **Catálogo por link**: vitrine pública da loja em
  `https://rafaelsous.github.io/vitrine-facil/loja.html?loja=<apelido>`
  (página estática em `docs/loja.html`, publicada pelo GitHub Pages),
  que a cliente abre sem instalar nada: logo, produtos com foto, preço
  e tamanhos com estoque (do menor para o maior: 35, 36, 37 ou PP, P,
  M, G, GG, XG — mesma ordem no app inteiro), busca sem acento,
  categorias e botão
  "Pedir pelo WhatsApp" por produto com mensagem pronta (inclui o
  tamanho tocado). Configura na aba Conta, seção recolhível "Catálogo
  por link", por loja: ligar/desligar (desligado por padrão — nada fica
  público sem ligar), apelido único no link (trocar o apelido mata o
  link antigo), telefone público do WhatsApp em campo separado e vazio
  por padrão (fica visível para qualquer pessoa com o link; sem
  telefone, o catálogo é só vitrine, sem botões), modo de estoque
  (não mostrar, "últimas peças" — padrão — ou quantidade exata),
  copiar/compartilhar o link e QR code gerado no aparelho. Cada
  produto tem o interruptor "Mostrar no catálogo" no formulário
  (ligado por padrão); produto oculto ou esgotado não aparece na
  página. A página lê os dados por uma única função pública do banco
  (`get_public_catalog`, migration `0011`) que só devolve campos de
  vitrine — custo, cliente, venda, contas a prazo e financeiro nunca saem — e
  as fotos/logo exibidas são cópias no bucket público `catalog-photos`,
  sincronizadas ao ligar/salvar e apagadas ao desligar/ocultar/excluir
  (os buckets originais continuam privados). Sem a migration `0011` o
  app funciona normalmente e a seção avisa que falta aplicá-la para
  ligar o catálogo. Para a página funcionar, preencha
  `docs/catalogo-config.js` com a URL e a chave publicável do projeto
  (os mesmos valores `EXPO_PUBLIC_*` do app; são públicos, nunca a
  `service_role`).
* **Código de barras**: código **opcional no produto e em cada tamanho**
  (migration `0012`), lido com a câmera (`expo-camera`, funciona no Expo
  Go) ou digitado no cadastro — na folha de tamanhos, os campos por
  tamanho ficam atrás de "Códigos por tamanho", para não poluir quem não
  usa. Na venda, o botão **"Ler código"** abre a câmera em leitura
  contínua: cada código achado adiciona 1 unidade (variante primeiro;
  código do produto com grade cai no primeiro tamanho com estoque),
  vibra e continua lendo; sem estoque avisa sem adicionar; código
  desconhecido oferece **cadastro rápido** (nome, categoria, preço e
  estoque) já com o código preenchido, e o produto entra na venda ao
  salvar. A busca de Produtos e da venda também encontra pelo código.
  Peça sem código de fábrica ganha **código interno** (`VF` + sequência
  da loja) no formulário do produto e, por tamanho, pelo botão
  **"Gerar códigos internos"** em "Códigos por tamanho" na folha de
  tamanhos — gera de uma vez para todos os tamanhos ainda sem código,
  sem colidir com códigos salvos nem com os digitados no formulário
  aberto; tocar fora da folha reverte quantidades e códigos. A
  **etiqueta em PDF** (folha A4, grade de 3 colunas, nome,
  preço, barras Code128 largas e o número escrito embaixo) pelo detalhe
  do produto, com quantidade configurável — reaproveita o `expo-print`
  do recibo. Código duplicado na loja é recusado nomeando o produto que
  já usa; dígito verificador EAN errado só avisa, não bloqueia (código
  interno não tem). QR lido é tratado como texto qualquer: nunca abre
  URL, só procura produto com aquele código. O **catálogo público não
  expõe** código de barras. Sem a migration `0012` o app funciona: o
  campo avisa que falta aplicá-la e o restante segue normal. A permissão
  de câmera já declarada passou a citar também a leitura de código; para
  a Play, `expo-camera` entra no próximo build como dependência nativa.
* **Exportar dados**: na aba Conta, na seção recolhível "Exportar dados da loja" (oculta por padrão; tocar no título exibe), linhas compactas (ícone, nome e contagem de registros) para exportar **produtos,
  clientes, vendas (uma linha por item) e financeiro** — produtos vão uma linha por variação, com a coluna do código de barras da loja ativa
  em CSV, pela folha de compartilhamento do sistema (WhatsApp,
  e-mail, Drive etc.). O botão de baixar de cada linha exporta um
  tipo só; tocar nos tipos seleciona vários — o cabeçalho da lista
  (colunas **Arquivo** e **Baixar**) seleciona ou desseleciona todos
  de uma vez — e um botão só baixa os CSVs juntos num
  (**Exportar todos** com tudo selecionado, **Exportar
  selecionados** na seleção parcial; sem seleção, desabilitado)
  arquivo ZIP montado no aparelho, sem biblioteca nativa e sem
  rede. A seleção começa vazia e é limpa ao fechar a seção ou sair
  da aba Conta — escolha antiga não fica carregada na próxima vez. Funciona offline e no Expo Go. Cada
  arquivo abre com um
  **resumo no topo** — título com o nome da loja, data da exportação e
  os totais do tipo (produtos: total investido em mercadorias e valor
  potencial de venda; clientes: total comprado e a receber; vendas:
  total vendido, recebido e saldo a receber; financeiro: entradas,
  saídas e saldo) — antes do cabeçalho, separadas por uma linha em
  branco, para os totais não contaminarem a soma das colunas. O
  resumo é estruturado (rótulo na primeira coluna, valor na segunda,
  largura igual à do cabeçalho) e toda célula de texto vai entre
  aspas: resumo em célula única, sem `;`, confundia a detecção
  automática de separador do LibreOffice Calc, que abria o arquivo
  separando por espaço e quebrava título e nomes palavra a palavra.
  Coluna opcional toda vazia (cor, código de barras, observações...)
  sai do arquivo. O formato abre direto no Excel pt-BR, no
  LibreOffice e no celular: separador `;` em todas as linhas, linhas
  CRLF, valores como número pt-BR (`1.234,56`, sem `R$`, para a
  planilha somar) e datas dd/mm/aaaa. Os bytes são gravados exatos
  via base64 começando com o BOM UTF-8 (EF BB BF): gravar a string
  direto abria certo no PC e com acentos quebrados no celular, onde
  a planilha/gravador pode descartar o BOM e ler como ANSI. Só entram
  dados da loja ativa; as **fotos dos produtos não vão no CSV**. É uma
  cópia para consulta/conferência — não é o backup do banco (ver
  "Backup semanal do Supabase").
* **Tour guiado por tela**: conta nova vê, na primeira visita a cada
  aba, no máximo 4 dicas curtas daquela tela (destaque com anel no
  elemento real; sem elemento visível, cartão central), sempre com
  Pular e "Pular tudo" no primeiro passo. Conta existente na
  atualização é marcada como vista em silêncio — ninguém que já usa
  é interrompido; o cadastro grava o registro do tour e quem entra
  sem registro é conta anterior a ele. Marcas só no aparelho, por
  usuário (`vitrine-facil-tour-v1-<userId>`, sem migration); trocar
  de aparelho reapresenta uma vez. Nunca aparece sobre formulário,
  modal, teclado ou carregamento, e funciona offline. Revisitar em
  Conta → Ajuda → "Rever o tour das telas": começa no Início e
  segue sozinho a ordem das abas (Produtos, Vendas, Clientes,
  Financeiro e Conta) ao concluir ou pular cada tela. Para validar
  como usuário novo sem apagar dados, usar uma conta fictícia nova
  (sair da atual só sem pendências de sincronização, criar a conta
  de teste e visitar as abas na ordem); a conta real continua
  intacta ao voltar. Componente próprio
  (`TourOverlay`), sem biblioteca de tour. Armadilhas já pagas: no
  Android, `measureInWindow` devolve o `y` sem a barra de status e
  o Modal translúcido ocupa a tela inteira — sem somar a barra, o
  anel de destaque nasce deslocado para cima; e concluir/pular
  grava a marca de forma assíncrona, então a decisão de mostrar
  precisa de trava na sessão e reverificação, senão o tour reabre
  uma segunda vez logo depois do Entendi/Pular; e a Home rola ao
  topo antes de o tour abrir (preparação + remedição após a
  rolagem), com anel só para alvo inteiro visível — tela rolada
  cortava o anel sobre o card de saldo.
* **Local-first transparente (Fase 3b estendida)**: toda criação e
  edição salva **primeiro no aparelho** e sincroniza em segundo plano
  imediatamente — mesmo online, a tela não espera a ida e volta ao
  servidor (cadastro demorando segundos no Wi-Fi era o problema). A
  mutação entra numa fila persistente (SQLite, por loja/usuário),
  aparece aplicada na hora (estoque, contas a prazo e financeiro
  somando) e é enviada em ordem, respeitando dependência (cliente e
  produto antes da venda; operações do mesmo registro encadeiam) e
  sem duplicar no reenvio (idempotência por `client_request_id`/PK
  gerada no aparelho — produto e variações inclusive, migration
  `0014`). **Transparência**: se sincronizar rápido, selo e faixa de
  pendente **não aparecem** e o sucesso não menciona fila; eles só
  surgem quando a pendência é real — offline, falha de envio,
  conflito ou demora além de ~8 segundos. Conflito (validação do
  servidor, apelido de catálogo em uso, foto/código/cópia pública que
  falhou) fica visível em português na lista de pendências, com
  "Tentar agora"/"Descartar" — a edição local permanece até resolver
  e nada é descartado sozinho. Sem conexão, registrar **venda nova
  (inclusive a prazo), cliente novo, pagamento a prazo de venda já
  sincronizada e movimentação manual** continua funcionando;
  **editar/excluir, produto novo, foto, catálogo e configurações só
  começam online** (offline aparecem desabilitados com "Precisa de
  conexão" escrito junto, também na dica acessível) — mas, começando
  online, salvam local e respondem na hora. Venda registrada offline
  **nunca é recusada por estoque** na sincronização: ela aconteceu,
  então o estoque pode ficar negativo e aparece sinalizado em
  Produtos ("Estoque negativo — confira") para ajuste. Pagamento
  offline entra no Financeiro na data em que aconteceu, não na da
  sincronização; sucesso offline avisa que será enviado quando houver
  internet, e detalhe/listas mostram o selo "Pendente de
  sincronização" enquanto a pendência for visível. Foto/logo nova é
  copiada para pasta persistente do aparelho e exibida do cache local
  na hora; o upload sobe em segundo plano pela fila. **Logout com
  pendência real é bloqueado**, mesmo invisível (sair apagaria registro
  não enviado). O catálogo público só reflete o que já sincronizou.
  Exceções ao local-first, por envolverem identidade/permissão no
  servidor: **conta, login e criar loja** continuam online e
  síncronos. Depende das migrations `0013` e `0014`; sem a `0014`,
  produto novo fica na fila como conflito nomeando a migration (criar
  pela assinatura antiga duplicaria num reenvio). `expo-sqlite` e
  `@react-native-community/netinfo` são dependências nativas:
  funcionam no Expo Go e entram no próximo build para a Play.
* **Imagens no aparelho**: logo e fotos de produto ficam em cache
  local persistente (`documentDirectory/image-cache`, chave
  bucket+caminho do Storage — caminho é imutável, foto/logo nova tem
  caminho novo, então a troca invalida sozinha). Após a carga da loja,
  **todas** as fotos (não só a capa da lista) e a logo são
  pré-carregadas em segundo plano, poucas por vez; ao exibir também
  baixa sob demanda. Primeira vez online vem da URL assinada e
  grava no aparelho; depois a imagem abre do arquivo local, inclusive
  offline e com a URL assinada expirada — o Supabase só é acionado de
  novo para foto/logo nova ou arquivo ausente. Foto removida, produto
  excluído e logo trocada apagam o arquivo local junto; logout apaga
  o cache inteiro; acima de 150 MB os arquivos mais antigos saem
  (rede de segurança para órfãs de outro aparelho). Compartilhar no
  WhatsApp reaproveita a foto já no aparelho, sem rede.
* **Rede lenta/dados móveis**: o login e a abertura do app não esperam
  baixar todos os dados — o app entra com o cache local da loja
  (AsyncStorage, sem URLs de foto/logo — as imagens vêm do cache
  local acima) e atualiza em segundo plano; as
  consultas de carga rodam em paralelo, só com as colunas necessárias, e
  as recargas automáticas (realtime/volta ao app) são agrupadas. As
  requisições têm timeout (25s; 120s para upload no Storage) com
  mensagem de conexão em português, em vez de travar para sempre.
  Refresh automático (abertura, voltar ao app/desbloquear, realtime,
  pós-sincronização) que falha por rede/offline é **engolido em
  silêncio**: cache continua na tela e a faixa "sem conexão" comunica —
  sem toast, sem cartão de erro e sem `console.error` (que vira aviso
  na tela no Expo Go; bug de 2026-12-24 ao desbloquear offline).
  **Pull-to-refresh offline fica desligado**: puxar a lista sem
  conexão não dispara refresh, spinner nem erro (estourava "falha ao
  carregar dados da loja" sobre o cache); o botão "Tentar novamente"
  do cartão de erro também fica desabilitado com o motivo. Online,
  tudo volta ao normal. Erro só aparece em ação explícita online
  (pull-to-refresh, "Tentar novamente", salvar) ou quando não é rede. A origem do refresh
  (`background`/`explicit`, `src/lib/refreshError.ts`) atravessa
  usuário → loja e pedido explícito durante refresh automático herda
  a origem explícita na rodada seguinte.
* **Financeiro**: saldo, entradas e saídas do mês, filtros cumulativos
  por período (data inicial e final em dd/MM/yyyy, com o calendário
  próprio do app, só data sem hora) e por
  tipo de movimentação (Entradas/Saídas; nenhum marcado traz os dois
  tipos, sempre respeitando o período) — a lista mostra só o que
  coincide com os filtros ativos e a faixa fixa "Resumo dos resultados",
  entre a lista e a barra de ação, mostra quantidade, entradas, saídas e
  saldo de todos os filtrados, lançamento manual de despesas e outras entradas,
  edição e exclusão. Receitas vinculadas a
  vendas só são alteradas editando a própria venda, para não dessincronizar.
* **Experiência**: skeleton loaders, indicador bloqueante durante
  processamentos, pull-to-refresh, mensagens de erro em linguagem simples,
  validação com erro no próprio campo, notificações toast próprias e
  popup de confirmação próprio (`src/components/ConfirmDialog.tsx`, no
  lugar do alerta nativo do Android, seguindo o tema claro/escuro),
  calendário próprio (`src/components/DateField.tsx` +
  `src/lib/calendar.ts`, sem biblioteca nativa: folha em formato de
  cartão na raiz seguindo o tema claro/escuro, em português, data
  selecionada em destaque no topo, hoje com anel e ponto, dia escolhido
  preenchido na cor da marca e dias fora do intervalo desabilitados —
  usado na data da venda, no vencimento da venda a prazo e nos filtros do
  Financeiro). Ao salvar uma venda, o botão nunca fica mudo: se algo
  impede salvar (item, cliente, data ou estoque) ou o servidor recusa,
  o motivo aparece em aviso fixo na própria tela, além do toast; o
  mesmo vale ao tentar editar venda com pagamento registrado. Os
  toasts (`src/components/Toast.tsx`, seguindo o tema claro/escuro, com
  ícone e cor por tipo: sucesso, informação, atenção e erro) são
  renderizados também dentro dos modais de tela cheia (venda, detalhes,
  seleção de cliente, compartilhamento no WhatsApp e calendário),
  porque o modal é uma janela nativa que cobre o toast da raiz. A
  duração do toast cresce com o tamanho da mensagem (teto de 10 s) e
  aviso emitido ao fechar um modal é disparado depois do fechamento,
  para nascer já na tela de trás e ficar legível pelo tempo todo. A
  pilha é central (`src/lib/toast.ts`) e só o viewport da janela do
  topo exibe: cada aviso aparece uma única vez, e fechar/expirar
  remove para todas as janelas — cópia por viewport fazia o aviso
  fechado reaparecer na janela de trás.
  Valores no
  formato brasileiro
  (ex.: `1.234,56`).

* **Listas longas paginadas**: Produtos, seleção de produto e histórico
  em Vendas, movimentações do Financeiro, Clientes e o seletor de cliente
  mostram inicialmente 20 registros e carregam mais 20 ao rolar até
  perto do fim (contador "Exibindo X de Y" no cabeçalho fixo e botão "Carregar mais" no fim da lista);
  mudar busca ou filtro volta para a primeira página.

## Acessibilidade e design

- Cores centralizadas em `src/theme.ts`, com contraste mínimo de 4,5:1
  (WCAG AA) para textos nos temas claro e escuro. Cor de texto e cor
  de fundo são tokens separados (`danger` x `dangerBackground`/
  `onDanger`): no tema escuro, o rosa claro de texto como fundo de
  botão destrutivo com texto branco caía para 1,9:1 — o fundo
  destrutivo é vermelho escuro nos dois temas (6,5:1 no escuro). No tema claro, o fundo
  é visivelmente mais escuro que os cartões e as bordas de cartões,
  campos e chips têm pelo menos ~3:1, para os limites ficarem claros;
  estados desabilitados/esgotados usam cores próprias em vez de
  transparência forte, que derrubava o contraste do texto.
- Formatos arredondados no padrão atual (Material 3 Expressive/iOS):
  botões em pílula, campos e buscas com cantos de 24px, cartões de
  16px e modais de 24px.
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
  migrations/            Schema, policies e funções do banco (0001 a 0013)
  seed.sql               Dados de demonstração (somente desenvolvimento)
```

> A pasta `src/db/` e os arquivos `drizzle*` são da fase inicial com banco
> local e **não são usados** pelo aplicativo atual, que usa o Supabase.

## Como executar

Pré-requisitos: Node.js LTS, um projeto no [Supabase](https://supabase.com)
e o aplicativo Expo Go no celular (ou um emulador Android).

### 1. Banco de dados (Supabase)

No SQL Editor do seu projeto Supabase, execute as migrations **nesta ordem**:

| Ordem | Arquivo                                      | O que faz                                                                                                                                       |
| ----- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `0001_vitrine_facil.sql`                     | Tabelas, perfil automático no cadastro e RLS                                                                                                    |
| 2     | `0002_sale_finance_link.sql`                 | Vínculo entre venda e lançamento financeiro                                                                                                     |
| 3     | `0003_store_logos.sql`                       | Bucket privado e policies das logos                                                                                                             |
| 4     | `0004_security_and_integrity.sql`            | Isolamento entre lojas, papéis, constraints e funções transacionais de venda/loja                                                               |
| 5     | `0005_product_variants.sql`                  | Variações/tamanhos por produto, com estoque próprio e venda por tamanho                                                                         |
| 6     | `0006_product_photos.sql`                    | Fotos de produto: tabela `product_photos` e bucket privado `product-photos`                                                                     |
| 7     | `0007_product_photos_policy_fix.sql`         | Corrige as policies de insert das fotos (upload recusado por RLS)                                                                               |
| 8     | `0008_customers_and_receivables.sql`         | Clientes, cliente obrigatório na venda, venda a prazo com vencimento e pagamentos parciais                                                      |
| 9     | `0009_multi_item_sales.sql`                  | Venda com vários produtos: RPCs `create_sale_items`/`update_sale_items`                                                                         |
| 10    | `0010_sale_date_and_due_date.sql`            | Data da venda informável e vencimento a prazo sem data passada                                                                                  |
| 11    | `0011_public_catalog.sql`                    | Catálogo por link: apelido/configuração da loja, visibilidade do produto, função pública `get_public_catalog` e bucket público `catalog-photos` |
| 12    | `0012_product_barcodes.sql`                  | Código de barras opcional no produto e na variante, único por loja em cada nível                                                                |
| 13    | `0013_offline_sync.sql`                      | Offline: idempotência de pagamento/movimentação, data do pagamento offline e venda já realizada sem recusa por estoque                          |
| 14    | `0014_local_first_product_ids.sql`           | Local-first: produto e variações nascem com o ID gerado no aparelho (`save_product` idempotente na criação)                                     |
| 15    | `0015_store_plans.sql`                       | Fase 4: plano free/pro da loja (existentes viram Pro, novas nascem gratuitas) e contador mensal de compartilhamentos com foto no WhatsApp       |
| 16    | `0016_new_stores_pro_during_closed_test.sql` | Teste fechado: loja nova nasce Pro (só o default; existentes intocadas). Reverter para `free` quando produção e cobrança entrarem               |

A migration `0014` (local-first) pode ser aplicada **antes ou depois**
do app novo: o parâmetro novo de `save_product` tem default e o app
antigo o ignora. O app novo sem a `0014` funciona — editar produto usa
a assinatura de sempre —, mas produto **novo** fica na fila como
conflito nomeando a migration até ela ser aplicada (a edição local
permanece na tela; aplicar a migration e tocar "Tentar agora"
sincroniza sem duplicar).
A migration `0013` (offline) pode ser aplicada **antes ou depois** do
app novo, sem janela apertada: colunas e parâmetros novos têm default e
o app antigo os ignora. O app novo sem a `0013` continua funcionando
online nas assinaturas antigas; registro offline de pagamento fica na
fila como conflito nomeando a migration até ela ser aplicada. Ela
também remove as travas de estoque `>= 0` de produtos/variações —
estoque negativo sinalizado é consequência aceita da venda offline
aceita na sincronização; o cadastro continua recusando estoque
negativo digitado.
A migration `0012` (código de barras) também pode ser aplicada **antes**
do app novo, sem janela apertada: as colunas nascem vazias e o app
antigo as ignora. O app novo sem a `0012` funciona normalmente — salvar
produto com código avisa que falta a migration e o código não grava,
sem perder o restante do cadastro.
A migration `0011` (catálogo por link) pode ser aplicada **antes** da
versão nova do app, sem janela apertada: as colunas novas nascem com
padrões seguros (catálogo desligado) e o app antigo as ignora. O app
novo sem a `0011` também funciona — só não liga o catálogo, e a seção
na aba Conta avisa que falta a migration.
A migration `0010` (data da venda informável e vencimento sem
passado) deve ser aplicada **junto com a versão nova do app, na mesma
janela, sem venda real no meio** (`db push` ou SQL Editor +
`migration repair`): o app novo envia `p_sale_date` às RPCs de venda
e sem a migration salvar venda falha. As RPCs novas substituem as da
`0009` com o parâmetro opcional (default `null`), então o app antigo
continua registrando venda com a data de hoje até a troca. A data da
venda fica em `sales.date` e no lançamento financeiro vinculado;
pagamento a prazo continua lançando receita na data do recebimento.
A migration `0009` (venda com vários produtos) deve ser aplicada
**junto com a versão nova do app, na mesma janela**: o app novo registra
vendas pelas RPCs `create_sale_items`/`update_sale_items` e sem a
migration o registro de venda falha. As RPCs antigas de item único
continuam existindo, então o app antigo segue funcionando até a troca.
A migration `0006` (fotos) pode ser aplicada a qualquer momento antes de
usar as fotos; sem ela o app funciona normalmente, apenas sem fotos.
A migration `0008` (clientes/vendas a prazo) deve ser aplicada **junto com a
versão nova do app, na mesma janela**: `create_sale`/`update_sale` mudam
de assinatura e passam a exigir cliente, então app antigo e novo não
funcionam com o banco do outro. Vendas existentes nascem quitadas
(`amount_paid = total`) e sem cliente (legado).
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
seed usa o primeiro usuário/loja do banco, só popula se a loja estiver
sem produtos e não deve ser executado no projeto com dados reais da loja.

Para executar pela CLI do Supabase no projeto linkado:

```powershell
npx supabase db query --linked --file supabase/seed.sql
```

Não use `db push --include-seed` para isso: se não houver migration
pendente, o push responde "Remote database is up to date" e **não roda o
seed**, sem mostrar erro. Alternativa: colar o conteúdo do arquivo no SQL
Editor do Supabase e executar por lá. No banco local, `supabase db reset`
aplica migrations e seed do zero.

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
- O catálogo por link é a única superfície pública: a função
  `get_public_catalog` (security definer, executável por `anon`) só
  responde para loja com catálogo ligado e só devolve nome/logo,
  telefone público informado, produtos visíveis com estoque (nome,
  categoria, cor, preço, tamanhos) e caminhos das cópias públicas de
  foto/logo. Nenhuma tabela tem policy para `anon`. O bucket público
  `catalog-photos` guarda só cópias do que está na vitrine, com escrita
  restrita a quem pode escrever na loja e sem listagem pública;
  desligar o catálogo apaga as cópias (a página para de responder na
  hora, mas URL de foto já copiada por alguém só morre quando o arquivo
  é apagado).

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

Envio para a Google Play: a faixa de destino fica em
`submit.production.android.track` no `eas.json` — não existe opção
`--track` no `eas submit`. Na fase de teste fechado a faixa é
`"alpha"` (Teste fechado - Alpha no Play Console, a que conta para a
regra dos 12 testadores por 14 dias; teste interno não conta). Com o
build de produção pronto, o envio é
`eas submit -p android --latest`. Trocar para `"production"` só na
fase de produção, depois da aprovação do teste fechado.

A logo é uma sacola de compras com um "V" interno, em branco sobre o
violeta da marca, com respiro generoso (símbolo a ~44% da largura do
ícone). O ícone segue o template oficial do Expo (Figma "Expo App Icon &
Splash"): `assets/icon.png` (1024×1024 opaco, iOS/web) e, no Android,
os três ícones adaptativos — `assets/adaptive-icon.png` (foreground
transparente, símbolo dentro da safe zone central para não cortar nas
máscaras circular/squircle), `assets/adaptive-icon-background.png`
(fundo violeta da marca) e `assets/adaptive-icon-monochrome.png`
(silhueta de uma cor para os themed icons do Android 13+), ligados em
`android.adaptiveIcon` no `app.json`. Ícone e splash são nativos:
mudança neles exige `npx expo prebuild --platform android --clean` e
APK novo; não aparecem no Expo Go.

A splash screen (via plugin `expo-splash-screen` no `app.json`) mostra
o ícone da sacola com "V" e o nome "Vitrine Fácil" centralizados sobre o fundo
do tema do dispositivo: claro (`assets/splash-icon.png`, símbolo
violeta sobre `#E9EEF5`) ou escuro (`assets/splash-icon-dark.png`,
símbolo branco sobre `#020617`). A imagem é quadrada com margens
generosas e largura de 260dp porque o Android 12+ recorta a splash
numa máscara circular — imagem larga demais corta as pontas do nome.
Ela só aparece em build nativo (dev client/preview/production); no
Expo Go, a splash é a do próprio Expo Go. O `App.tsx` segura a splash
(`preventAutoHideAsync`) até a sessão/cache estarem prontos e só então
a esconde (`hideAsync`).

O fundo da janela do Android (`backgroundColor` no `app.json` +
plugin local `plugins/with-night-window-background.js` para a variante
noturna) é a mesma cor do fundo do tema/loading. Isso é proposital:
entre a splash sumir e o primeiro frame do app — principalmente no
dev client enquanto o bundle carrega do Metro — o Android mostra o
fundo da janela; com a cor igual à do loading, esse intervalo não
aparece como tela vazia de outra cor. Não tente igualar esse fundo à
splash com drawable: o Android 12+ exibe o ícone da splash em tamanho
reduzido e o drawable em outro, gerando piscada entre dois tamanhos
(testado em 2026-12-20). Mudança de splash/fundo é nativa:
`npx expo prebuild --platform android --clean` + build novo (o
`expo run:android` sozinho não refaz o prebuild se `android/` já
existe).

### iOS

O projeto está pronto para iOS no que depende de configuração (validado
por prebuild iOS, sem aparelho Apple): `ios.bundleIdentifier`
`com.vitrinefacil.app`, ícone nas três aparências do iOS
(`ios.icon` no `app.json`: claro `assets/icon.png`, escuro
`assets/ios-icon-dark.png` e tinted `assets/ios-icon-tinted.png`, todos
1024×1024), splash clara/escura seguindo o dispositivo, permissões de
câmera/fotos em português, esquema `whatsapp` liberado para o
compartilhamento e `usesNonExemptEncryption: false` (o app só usa
HTTPS padrão, o que evita a pergunta de export compliance no App
Store Connect). O `expo-system-ui` faz o fundo raiz acompanhar o tema
nas duas plataformas. Os perfis do `eas.json` já servem para iOS:
`npx eas-cli@latest build -p ios --profile preview` (ou `production`).

O que falta para testar/publicar no iOS depende de conta e aparelho:
conta Apple Developer (US$ 99/ano), certificado/provisioning (o EAS
gera na primeira build interativa), app criado no App Store Connect e
um iPhone/iPad ou TestFlight para validar no aparelho (teclado,
compartilhamento com foto no WhatsApp, câmera/galeria e splash).
Nenhuma credencial Apple fica no repositório.

Para instalar e testar no aparelho antes de publicar, gere o APK do
perfil `preview`: `npx eas-cli@latest build -p android --profile preview`
(lembre de cadastrar as variáveis também no ambiente `preview`).

## Atualizando dependências

Prefira o instalador do Expo para manter as versões compatíveis com o SDK:

```bash
npx expo install nome-do-pacote
```

Antes de entregar ou aplicar um `package.json`/`package-lock.json` novo
(ex.: extraindo um zip de alterações sobre o projeto), confira se as
versões não rebaixam o que já está instalado:

```bash
npx expo install --check
```

Se ele apontar pacotes desatualizados, rode `npx expo install --fix`
para alinhar tudo ao SDK vigente antes de commitar — um lockfile antigo
extraído por cima rebaixa `expo` e dependências e quebra o projeto.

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

- **Tela de erro no Expo Go ao abrir**: se o erro citar `RNShare`
  (`'RNShare' could not be found`), é versão antiga do código importando o
  `react-native-share` no topo do arquivo — o módulo nativo não existe no
  Expo Go e derruba o app na abertura; atualize para a versão com
  carregamento tardio (no Expo Go o compartilhamento cai para a folha do
  sistema, só com texto). Nos demais casos, confirme que as migrations
  0001–0013 foram aplicadas, que o `.env` está preenchido e reinicie com
  `npx expo start -c`.
- **“O aplicativo ainda não foi conectado ao servidor”**: faltam as
  variáveis `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_KEY` no `.env`.
- **Cadastro cria o usuário mas não entra** (usuário aparece em
  `auth.users`, sem loja): a confirmação de e-mail está ativada no
  Supabase (Authentication → Sign In / Providers → Email → "Confirm
  email"). Com ela ativada, o cadastro cria o login e aguarda a
  confirmação por e-mail — a loja só pode ser criada depois do primeiro
  login, na aba Conta. Para o uso da loja, o recomendado é **desativar**
  "Confirm email": o cadastro passa a criar conta e loja de uma vez.
  Usuário já criado e não confirmado pode ser confirmado manualmente em
  Authentication → Users, ou excluído para cadastrar de novo.
- **Máscaras e teclados por tipo de dado**: dinheiro (`decimal-pad`,
  dígitos viram centavos), telefone/WhatsApp (`phone-pad`, máscara
  brasileira; no catálogo, entrada internacional com `+` fica como
  digitada e o salvo é só dígitos com DDI), quantidade (`number-pad`, só
  dígitos), apelido do catálogo (minúsculas sem acento, espaço vira
  hífen) e e-mail (sem espaços, minúsculas). Correção automática só em
  texto livre. Datas não são digitadas: usam o calendário do app.
- **Teclado sobrepondo campos**: no Android, nenhuma compensação
  manual — `softwareKeyboardLayoutMode: "resize"` já redimensiona a
  janela (tab bar acima do teclado). Padding manual por cima, seja
  `KeyboardAvoidingView` com `behavior="padding"` ou compensação
  medida, conta o teclado duas vezes: esmaga o conteúdo flexível e
  abre um vão vazio enorme entre a barra de ação e a tab bar em todas
  as telas (regressão de 2026-12-23, prints do Rafael). No iOS, onde a
  janela não redimensiona, o `AppKeyboardAvoidingView` usa KAV
  `behavior="padding"`. Também não use `tabBarHideOnKeyboard`:
  esconder/mostrar a tab bar a cada teclado fazia a tela piscar. No
  formulário das telas de lista, o título da tela sai para a altura ir
  aos campos. E a cadeia de altura (raiz → contêiner → FlatList →
  barra inferior) usa `flex: 1` em `style` explícito, nunca só
  `className`: `SafeAreaView` de biblioteca externa não recebe
  `className` do NativeWind sem `cssInterop`, o flex da raiz era
  ignorado e a lista colapsava a zero no resize do teclado mesmo sem
  compensação nenhuma — barra de ação logo abaixo do cabeçalho e vão
  vazio enorme abaixo dela (print de 2026-12-23). O `Screen` usa só
  edge `top`; o inferior é da tab bar/barra de ação. Dentro dos
  modais (venda, seletor de cliente), nem flex explícito em toda a
  cadeia resolveu: a janela virtualizada da `FlatList` colapsava no
  resize do teclado (lista invisível, rodapé logo abaixo do cabeçalho
  e vão vazio até o teclado — prints de 2026-12-23, registrar/editar
  venda). Por isso a lista de produtos da venda e a de clientes do
  seletor são `ScrollView` comum com `flex: 1` em `style`, renderizando
  só a página visível (20 em 20, mais ao rolar perto do fim ou pelo
  botão "Carregar mais"). Não volte `FlatList` para dentro desses
  modais; nas telas de lista (fora de modal) ela continua. E nem a
  `ScrollView` bastou no Expo Go: a janela do `Modal` não redimensiona
  com o teclado como a janela principal, então todo modal com campo
  de texto (venda, seletor de cliente, detalhes, compartilhar, folha
  de tamanhos) usa `ModalKeyboardContainer`
  (`src/components/AppKeyboardAvoidingView.tsx`): altura explícita =
  janela menos altura do teclado (eventos do `Keyboard`, função pura
  `modalContainerHeight` em `src/lib/keyboard.ts`), animada junto com
  ele, área rolável `flex: 1` dentro e rodapé no fluxo logo acima do
  teclado. Sem teclado, altura cheia. Não volte a depender de
  flex/resize dentro de modal. **Causa final medida no aparelho
  (2026-12-23)**: o rodapé usava `paddingBottom: Math.max(insets.bottom,
16)` e, com o teclado aberto no Android edge-to-edge, `insets.bottom`
  vira a altura do teclado (312) — o rodapé cresceu de 130 para 442 e
  esmagou a área rolável a zero. Respiro inferior de rodapé/tab bar
  sempre via `bottomInsetPadding` (`src/lib/keyboard.ts`), que limita
  o inset a 34; nunca `Math.max(insets.bottom, N)` direto.
- **Safe area superior tem um dono só**: normalmente a `Screen`
  (edge `top`); com a faixa global de sincronização visível acima da
  navegação, é a faixa quem aplica `insets.top` e a `Screen` sai da
  edge via `TopSafeAreaConsumedProvider` (`App.tsx`). Sem isso a
  faixa ficava por trás da barra de status e o inset ainda duplicava
  abaixo dela (2026-12-24).
- **Teclado reabrindo ao fechar modal**: todo fechamento de
  modal/diálogo/formulário chama `dismissKeyboard()` antes de fechar
  (`src/lib/keyboard.ts`). Sem isso, no Android o foco volta para a
  busca da lista atrás do modal e o teclado reabre sozinho ao cancelar
  venda/exclusão. Detalhe de venda também reseta o estado a cada
  abertura (registrar pagamento sempre fechado, rolagem no topo): o
  componente continua montado entre aberturas e o estado vazava.
- **Rolagem travando no meio do gesto**: não envolva telas roláveis em
  `TouchableWithoutFeedback`/`Pressable` de tela inteira nem aninhe
  `FlatList` dentro de outra lista — os dois disputam o gesto com a rolagem.
  A estrutura em `src/components/Screen.tsx` já evita isso, o
  pull-to-refresh não usa o overlay bloqueante e atualizações simultâneas
  (realtime/voltar ao app) são agrupadas para não trocar os dados da lista
  durante o gesto. Se voltar a travar, anote a tela, se o teclado estava
  aberto e se foi logo após puxar para atualizar.

### Home presa no carregamento (skeleton infinito)

Se a carga dos dados da loja falhar em ação explícita ou por erro que
não é de rede (variável do Supabase ausente no ambiente do build ou
migration pendente), a Home mostra um aviso com "Tentar novamente" em
vez de ficar no skeleton; falha de rede em refresh automático é
silenciosa e mantém o cache (ver "Rede lenta/dados móveis"). Confira as
variáveis `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_KEY` no
ambiente EAS do perfil usado e se as migrations foram aplicadas.

### Logo/fotos piscando ao voltar para a tela

As imagens do Storage usam URL assinada. Gerar uma URL nova a cada
atualização fazia o app baixar a imagem de novo (a logo sumia e
reaparecia). O app mantém cache das URLs assinadas enquanto válidas
(`src/store/AppStore.tsx`), então a mesma imagem não é recarregada a
cada refresh.

### Build local no Windows: "Filename longer than 260 characters"

O Ninja/CMake 3.22.1 (padrão do AGP) falha com caminhos longos nos
objetos do codegen. O projeto já força o CMake 3.31.6 via plugin local
`plugins/with-cmake-version.js` (instale essa versão no Android SDK) e
não usa mais `react-native-gesture-handler`/`reanimated`, cujos
caminhos eram os mais longos. Também ajuda habilitar caminhos longos
no Windows (`LongPathsEnabled=1` no registro, como administrador,
reiniciando depois) e manter o projeto num caminho curto (ex.: `C:\vf`).
Após mudar algo nativo, rode `npx expo prebuild --platform android
--clean` antes do `gradlew.bat assembleRelease`. No **EAS Build**
(nuvem) o plugin se desativa sozinho (`EAS_BUILD=true`): a imagem do
EAS não tem o CMake 3.31.6 (erro `CXX1300`) e o Linux não tem o limite
de caminho do Windows.

## Backup semanal do Supabase

No plano gratuito não há backup automático diário, então faça backup
manual toda semana, guardando fora do repositório (nuvem pessoal ou HD
externo) e mantendo as 4 últimas semanas:

```powershell
$data = Get-Date -Format "yyyy-MM-dd"
New-Item -ItemType Directory -Force "C:\Backups\vitrine-facil\$data"
npx supabase db dump --remote --role-only -f "C:\Backups\vitrine-facil\$data\roles.sql"
npx supabase db dump --remote -f "C:\Backups\vitrine-facil\$data\schema.sql"
npx supabase db dump --remote --data-only --use-copy -f "C:\Backups\vitrine-facil\$data\data.sql"
$env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<chave service_role do painel>"
node scripts/backup-storage.mjs "C:\Backups\vitrine-facil\$data"
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
```

O dump do banco **não** inclui os arquivos do Storage; quem copia as
fotos de produto e as logos é o `scripts/backup-storage.mjs`. Não use
`supabase storage cp` para isso: na CLI atual ele não copia do projeto
remoto para a máquina local ("Unsupported operation"). A chave
service_role fica só no terminal, nunca no `.env` do app nem em commit.
Os scripts administrativos do Storage (`backup-storage.mjs` e
`limpar-storage.mjs`) compartilham a leitura das variáveis, a criação
do client e a listagem recursiva de buckets em
`scripts/lib/storage-admin.mjs`.

## Preparar para uso real (limpar dados de teste)

Quando os testes acabarem e a loja for usar de verdade, limpe os dados
de teste. Por padrão a limpeza apaga também os arquivos de logo (o
bucket `store-logos` em si permanece, para a cliente poder subir a logo
dela depois):

1. **Backup primeiro** se houver qualquer dúvida (Supabase → Database →
   Backups). A limpeza não tem desfazer.
2. **Storage** (fotos de produto e logos): defina `SUPABASE_URL` e
   `SUPABASE_SERVICE_ROLE_KEY` só no terminal (nunca no `.env` do app) e
   rode `node scripts/limpar-storage.mjs` para pré-visualizar; depois
   `node scripts/limpar-storage.mjs --confirmar` para apagar fotos e
   logos. Use `--manter-logos` apenas se quiser preservar as logos.
   Se quiser remover também o bucket `store-logos` em si, acrescente
   `--remover-bucket-logos` — mas aí o app não envia logo de loja até
   recriar o bucket rodando de novo a migration `0003_store_logos.sql`;
   para o uso real, esvaziar e manter o bucket é o recomendado.
3. **Banco**: no SQL Editor, rode a Parte 1 de
   `supabase/scripts/limpar-dados-de-teste.sql` e confira as contagens;
   troque a confirmação para `'APAGAR'` e rode o script inteiro. Ele
   apaga produtos, variações, fotos (registros), vendas, pagamentos,
   clientes e financeiro, mantendo usuários, lojas e vínculos. A Parte 4 do mesmo
   script remove também o **usuário de teste e as lojas dele** (informe
   o e-mail dele no script e confirme com `'APAGAR'`), sem tocar nas
   lojas dos demais usuários. Se as logos foram apagadas no passo 2,
   confirme também a Parte 5, que limpa o `logo_path` das lojas
   restantes para não apontar para arquivo inexistente (pule a Parte 5
   se usou `--manter-logos`).
4. **Limpeza total (recomeçar do zero)**: a Parte 6 do mesmo script
   apaga tudo, inclusive lojas, perfis e os **logins em `auth.users`**,
   confirmando com `'APAGAR-TUDO'`. É ela que resolve o caso "tabelas
   vazias, mas o cadastro recusa o e-mail": o e-mail continua existindo
   como login mesmo sem nenhum dado nas tabelas do app. Depois dela, o
   primeiro cadastro no app cria usuário e loja do zero. Combine com o
   passo 2 para também esvaziar o Storage.
5. Abra o app logado e confira: Home zerada, sem produtos/vendas e sem
   o usuário/lojas de teste. Limpe a variável com a chave service_role
   do terminal ao terminar.

### Limpeza pela CLI do Supabase

Não há um comando único da CLI que apague dados e usuário; o caminho é
combinar os scripts acima. O Storage é o passo 2 (script Node). O banco
pode ser limpo pela CLI com:

```powershell
npx supabase db query --linked --file supabase/scripts/limpar-dados-de-teste.sql
```

Atenção: rodar o arquivo como está **não apaga nada** — as travas de
confirmação (`'NAO'` → `'APAGAR'`/`'APAGAR-TUDO'`) estão dentro do
script e precisam ser editadas antes, conferindo a pré-visualização
(contagens e e-mails) da parte escolhida. Para não editar o arquivo do
projeto, prefira o SQL Editor colando só a parte desejada. Apagar um
usuário específico também é SQL (Parte 4; Parte 6 para todos) ou o
painel em Authentication → Users — a CLI não tem comando próprio para
isso. Nunca rode a Parte 6 depois do cadastro real: ela apaga também o
usuário e a loja recém-criados.

## Limitações conhecidas

- Offline cobre registrar venda, cliente, pagamento a prazo de venda
  já sincronizada e movimentação manual. Editar/excluir, produto novo,
  foto, catálogo e configurações só começam online (salvando local e
  sincronizando atrás); pagamento de venda ainda pendente só depois
  que ela sincronizar. Conta, login e criar loja são online e
  síncronos. Dois aparelhos editando o mesmo registro ao mesmo tempo
  só reconciliam na sincronização — conflito aparece em português,
  nunca é descartado sozinho (o desenho assume um aparelho principal
  por loja) — e o catálogo público pode mostrar peça já vendida até
  sincronizar.
- Não emite nota fiscal nem integra meios de pagamento; a forma de
  pagamento é apenas um registro.
- Produto que já foi vendido não pode ser excluído (histórico preservado);
  ajuste o estoque para zero para tirá-lo de circulação.
- Os testes automatizados (`src/__tests__/`, Jest + React Native Testing
  Library) cobrem formatação/validação de valores, formulário de produto,
  estoque baixo/esgotado, filtro financeiro por período, e-mail, toast,
  compartilhamento no WhatsApp, clientes/vendas a prazo, busca de clientes,
  carrinho de venda com vários itens, catálogo por link (apelido/telefone/mensagem de pedido/visibilidade), código de barras (normalização, busca variante-primeiro, conflito, código interno, Code128 e etiqueta), exportação CSV (escape de
  separador/aspas/quebra de linha, BOM, valores e datas), recibo em
  PDF (HTML e escape de textos do usuário, venda a prazo parcial), calendário próprio e validações
  de data da venda/vencimento, id de requisição, seleção/câmera
  de fotos do produto e logo da loja (módulos do Expo mockados),
  componentes básicos, seção recolhível e interruptor, leitor de
  código de barras (permissão, trava anti-repetição, lanterna e
  código desconhecido, câmera mockada), fila local-first (ordem,
  dependências múltiplas, backoff, conflito sem retry, limiar de
  transparência de 8s, persistência SQLite simulada, upload pendente
  de foto/logo e faixa de pendências), compensação de teclado
  iOS/Android e altura do modal com teclado, o padrão das telas de
  lista (cabeçalho fixo, paginação incremental e ação primária
  inferior) e contraste dos
  temas claro e escuro; o CI
  (`.github/workflows/ci.yml`) roda typecheck, lint, Sonar, Prettier e
  testes com cobertura a cada push/pull request. A análise do
  SonarCloud roda via CI (a análise automática não importa cobertura):
  o Jest gera `coverage/lcov.info`, o `sonar-project.properties` aponta
  para ele e o passo SonarCloud Scan envia a análise usando o secret
  `SONAR_TOKEN` do GitHub — sem o secret, o passo é pulado e o CI segue
  verde. Para ativar: em SonarCloud > Administration > Analysis
  Method, trocar para CI-based analysis (desliga a automática),
  conferir `sonar.projectKey`/`sonar.organization` no
  `sonar-project.properties` e cadastrar o token gerado como secret
  `SONAR_TOKEN` no GitHub (Settings > Secrets and variables >
  Actions). O escopo da cobertura no Sonar
  (`sonar.coverage.exclusions`) espelha o `collectCoverageFrom` do
  Jest — lógica em `src/lib`, tema e os componentes testados
  (básicos, seção recolhível, interruptor, peças de lista, teclado,
  leitor de código de barras e configuração do catálogo); telas,
  store e os demais modais dependem de Supabase/aparelho e são
  validados manualmente, então ficam fora do percentual (sem isso o
  Sonar reportava ~16% dividindo pelo app inteiro). Armadilha
  (2026-12-23): componente novo fora do `collectCoverageFrom` E fora
  das exclusões do Sonar conta como 0% e derruba a cobertura — seis
  componentes somaram ~1.200 linhas a 0% assim. Componente novo
  testável entra na coleta com teste na mesma entrega; só fica fora
  quem entra conscientemente em `sonar.coverage.exclusions`. Arquivos de teste,
  mocks, configs e a camada `src/db` (Drizzle/SQLite não usada) ficam
  fora da análise (`sonar.exclusions`/`sonar.tests`) — teste não é
  código de produção e contava como 0% de cobertura. Fluxos com Supabase e
  gestos no aparelho continuam dependendo de teste manual.

## Páginas públicas (Play Store e catálogo)

As páginas exigidas pelo Google Play — política de privacidade e exclusão
de conta — ficam em `docs/privacidade.html` e `docs/excluir-conta.html` e
são publicadas via GitHub Pages: no repositório, **Settings > Pages**,
fonte na branch `main`, pasta `/docs`. As URLs resultantes, para colar no
Play Console, são:

- `https://rafaelsous.github.io/vitrine-facil/privacidade.html`
- `https://rafaelsous.github.io/vitrine-facil/excluir-conta.html`

Antes de publicar, substitua o marcador `[EMAIL-DE-CONTATO]` nas duas
páginas pelo e-mail de contato do desenvolvedor.

Na mesma pasta `docs/` fica a página do catálogo por link
(`loja.html` + `loja.css` + `loja.js`), publicada pelo mesmo GitHub
Pages. Antes do push que a publica, preencha `docs/catalogo-config.js`
com a URL e a chave **publicável** do projeto Supabase (os mesmos
valores `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_KEY` do app —
são públicos por desenho e o RLS/função pública limitam o acesso;
nunca a chave `service_role`). Sem preencher, a página mostra só o
estado neutro de catálogo inativo. O link de cada loja é
`https://rafaelsous.github.io/vitrine-facil/loja.html?loja=<apelido>`.
