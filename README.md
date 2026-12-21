# OccultNow

O OccultNow é uma aplicação web para consultar e acompanhar previsões de
ocultações estelares disponibilizadas pelo Solar System Portal do LIneA.
A busca considera uma localização de observação, um período e filtros
astronômicos. A interface apresenta os eventos em uma tela inicial, uma lista e
uma página de detalhes.

O projeto usa HTML, CSS e JavaScript no navegador e um servidor Python local
para servir a interface e consultar a API do Portal. A interface está em inglês,
com controles voltados ao uso por toque e layout de até 480 px de largura,
centralizado em telas maiores.

## PWA e hospedagem

Por padrão, a interface e o proxy Python usam a mesma origem. O projeto pode ser
executado localmente sem conta em serviços externos. A publicação é separada.

### Render Free

1. Envie o repositório para o GitHub. No Render, crie um **Blueprint** a partir
   desse repositório e selecione a branch com o arquivo [render.yaml](render.yaml).
2. Confira o plano Free e o nome disponível. O serviço instala o Waitress,
   executa a aplicação WSGI na porta definida pelo Render e usa
   `/api/health` para verificar o processo. Essa rota não testa o LIneA.
3. Abra o endereço HTTPS atribuído pelo Render. Cadastre um sítio e confira
   uma busca e seus detalhes. O primeiro acesso após suspensão pode demorar.
   O Blueprint deixa atualizações automáticas desligadas para controlar o lançamento.

Para reproduzir o serviço localmente, em um ambiente virtual ativo, execute
`python3 -m pip install -r requirements.txt` e depois
`waitress-serve --listen=127.0.0.1:8000 wsgi:application`.

### GitHub Pages e Portal LIneA

Se a página pessoal apenas apontar para a aplicação, use o link HTTPS do Render.
Para hospedar a interface no GitHub Pages, publique **o conteúdo** de
`public/dashboard/` na subpasta desejada, incluindo ícones, licenças e módulos.
Na cópia publicada, ajuste [config.js](public/dashboard/config.js) para
`{ mode: "proxy", proxyOrigin: "https://SEU-SERVICO.onrender.com" }`.
Defina no Render a variável `FRONTEND_ORIGIN=https://SEU-USUARIO.github.io`
com a origem exata do site, sem caminho ou barra final. Para domínio personalizado,
use a origem HTTPS desse domínio. CORS permite a leitura pelo navegador e não
restringe clientes externos. O GitHub Pages serve somente a parte estática.

Na mesma origem de `https://solarsystem.linea.org.br`, ou após liberação de
CORS pelo Portal, publique os mesmos arquivos com `{ mode: "direct" }`.
O navegador consulta o Portal, converte os filtros, percorre as páginas e
valida as respostas. O Python passa a ser dispensável nesse ambiente.
Ao mudar de origem, os sítios e resultados do navegador permanecem na origem anterior.

### Instalação e uso offline

Abra a aplicação com conexão, em HTTPS ou localhost. Use a opção de instalação
do navegador ou **Adicionar à Tela de Início**. Depois que o service worker
terminar a instalação, reabra o endereço inicial sem rede para consultar a
última lista salva. Novas buscas, detalhes e trajetórias exigem conexão.
O cache de arquivos se limita à subpasta do PWA. Ao adicionar arquivos usados
offline, atualize a lista e a versão em `service-worker.js`.
A fonte [Material Icons](https://github.com/google/material-design-icons)
é distribuída localmente com a licença Apache 2.0 em `vendor/material-icons/`.

## Estrutura do projeto

```text
occultnow/
├── AGENTS.md                    # Diretrizes de organização e manutenção
├── README.md
├── render.yaml                  # Blueprint do Render Free
├── requirements.txt             # Dependência WSGI
├── wsgi.py                      # Entrada do Waitress
├── server.py                    # Servidor HTTP, filtros, paginação e cache
├── public/
│   └── dashboard/
│       ├── index.html           # Estrutura da interface e formulários
│       ├── styles.css           # Layout, temas e animações
│       ├── api.js               # Busca, detalhes e trajetórias
│       ├── config.js            # Modo e origem do proxy
│       ├── manifest.webmanifest # Instalação
│       ├── service-worker.js    # Abertura offline
│       ├── icons/               # Ícones do PWA
│       ├── app.js               # Estado, buscas, renderização e persistência
│       ├── local-circumstances.js # Cálculo local independente da interface
│       └── vendor/linea-occultation/ # Rotinas astronômicas do LIneA e licença
└── tests/
    ├── test_pagination.py        # Testes do servidor com API simulada
    ├── test_timezones.py         # Fusos regionais e offsets UTC fixos
    ├── test_event_details.py     # Dados e trajetória do evento; falhas e cache
    ├── test_refresh.js           # Testes da atualização com ambiente simulado
    ├── test_home.js              # Próximo evento, sequência e contagem regressiva
    ├── test_locations.js         # Cadastro de sítios e captura de posição
    ├── test_local_circumstances.js # Referências numéricas e validação do cálculo
    ├── test_event_details.js     # Carregamento local, troca de sítio e repetição
    └── fixtures/local-circumstances/ # Evento, trajetória e resultados de referência
```

Não há etapa de compilação, empacotador JavaScript, banco de dados ou dependências
Python de terceiros exigidas por `python3 server.py`. Diretórios `__pycache__` são gerados
pelo Python e não fazem parte da aplicação.

## Organização do código

A separação entre estrutura, apresentação e comportamento é uma diretriz do
projeto, registrada também em `AGENTS.md`:

- **HTML:** estrutura e rótulos dos componentes, com `<template>` para as partes
  criadas dinamicamente.
- **CSS:** cores, tamanhos, disposição responsiva e estados visuais.
- **JavaScript:** estado, consultas, cálculos, formatação de valores, preenchimento
  do DOM e eventos de interação.

Details já segue essa organização. Seus templates de cabeçalho, circunstâncias
locais, circunstâncias geocêntricas e mensagens ficam em `index.html`.
`localDetailsModel()` e `geocentricDetailsModel()` preparam dados sem gerar HTML;
as funções de apresentação clonam os templates e preenchem os campos com
`textContent`. A data e o horário ocupam elementos separados, dispostos em linhas
pelo CSS. Os cálculos astronômicos continuam em um módulo independente.

Home também usa templates no HTML, com seleção cronológica e preparação de
valores separadas do preenchimento da interface. A atualização do contador não
reconstrói a tela a cada segundo.

Outras partes antigas, como a lista de eventos e as listas de sítios, ainda usam
HTML em strings no JavaScript. Sua migração deve acompanhar a manutenção dessas
áreas, seguindo a mesma diretriz e preservando comportamento e aparência.
Novos componentes devem nascer com essa separação, sem exigir frameworks ou
etapa de compilação.

## Requisitos

- Python 3.10 ou superior; a implementação foi verificada com Python 3.11.
- Base de fusos horários IANA disponível para `zoneinfo`, usado nos intervalos
  personalizados. Em sistemas sem essa base, pode ser necessário instalar
  `tzdata` no ambiente Python: `python -m pip install tzdata`.
- Navegador atualizado, com JavaScript e armazenamento local habilitados.
- Acesso à internet no equipamento que executa o servidor para consultar o LIneA.
- Para acessar de outro dispositivo, conexão de rede entre ele e o servidor.

GPS e manutenção da tela ligada são recursos opcionais e dependem do suporte e
das permissões do navegador. A aplicação continua permitindo coordenadas manuais
quando a captura de localização não estiver disponível.

## Executar localmente

Na pasta do projeto:

```bash
python3 server.py
```

No Windows, conforme a instalação do Python, use:

```powershell
py server.py
```

Por padrão, o servidor:

- Escuta em `0.0.0.0`, porta `8000`.
- Imprime o endereço local do computador e uma sugestão de endereço para o celular.
- Tenta abrir o navegador do computador automaticamente.
- Permanece ativo até ser interrompido com `Ctrl+C`.

No computador que executa o servidor, acesse:

```text
http://127.0.0.1:8000
```

No celular, tablet ou outro computador da mesma rede, use o IP do equipamento
que executa o Python, por exemplo:

```text
http://192.168.1.25:8000
```

`localhost` no celular aponta para o próprio celular. Para acessar o servidor
executado no computador, use o endereço de rede do computador. Ele precisa
permanecer ligado e com o processo Python em execução.

### Opções de inicialização

| Opção | Padrão | Efeito |
| --- | --- | --- |
| `--host` | `0.0.0.0` | Interface de rede em que o servidor escuta |
| `--port` | `8000` | Porta HTTP |
| `--no-browser` | Desativada | Impede a abertura automática do navegador |

Exemplo com outra porta:

```bash
python3 server.py --port 8080 --no-browser
```

Exemplo restrito ao próprio computador:

```bash
python3 server.py --host 127.0.0.1 --no-browser
```

Nesse último caso, o acesso por outros dispositivos não estará disponível.
O endereço de rede impresso é uma sugestão obtida pelo servidor e pode não
corresponder à interface desejada em equipamentos com VPN ou várias redes.

## Primeiro uso

1. Abra a interface e entre nas preferências pelo botão de três pontos.
2. Em **Locations**, escolha **ADD LOCATION**.
3. Informe o nome do sítio e as coordenadas, ou ative **Use autolocation** para
   capturar a posição atual.
4. Confira o **UTC offset** e salve a localização. O primeiro local salvo se torna
   ativo automaticamente.
5. Abra **SEARCH**, escolha o período e ajuste os filtros.
6. Pressione **SEARCH EVENTS**.

Sem coordenadas válidas, a interface solicita uma localização e não envia a busca.
Uma localização também pode ser criada pelos atalhos da própria tela de busca.

## Localizações de observação

É possível cadastrar vários locais, editar seus dados, excluir um local e escolher
qual deles fica ativo. Na lista **Locations**, clique no círculo ao lado de um
sítio para ativá-lo; apenas um sítio pode ficar ativo por vez. Clicar no nome ou
na seta abre o editor, sem alterar a seleção. A escolha é salva no navegador e
o editor não tem mais um botão separado de ativação. Ao excluir o local ativo, o primeiro local restante passa a
ser o ativo; se não houver outro, será necessário cadastrar ou informar coordenadas.

No **SEARCH**, tocar no cartão **ACTIVE LOCATION** abre uma lista rolável de
sítios salvos dentro da própria busca. O sítio ativo aparece marcado. Selecionar
um item atualiza o cartão, salva a escolha e fecha a lista, sem alterar os filtros
ou disparar uma consulta. Tocar fora da lista, no cartão novamente ou pressionar
Escape também fecha o seletor. Cadastro e edição continuam no **Settings**.

Cada localização guarda:

| Campo | Uso atual |
| --- | --- |
| Nome | Identificação na interface, com até 50 caracteres |
| Latitude | Coordenada em graus decimais, de −90 a 90 |
| Longitude | Coordenada em graus decimais, de −180 a 180 |
| Altitude | Valor opcional em metros, editável e preenchido pela geolocalização quando disponível |
| Precisão | Fornecida pela geolocalização; aparece numa mensagem após a captura |
| Origem | Coordenadas manuais ou obtidas por GPS/geolocalização |
| Fuso horário | Auto pelo fuso do dispositivo, offset UTC fixo ou fuso regional de um cadastro anterior |

Somente latitude e longitude são enviadas como coordenadas à API de eventos.
Altitude e precisão ficam armazenadas no navegador e não entram nos filtros da
consulta atual.

A barra de status, o resumo da Home e a tela de carregamento identificam o local
pelo nome do sítio. Coordenadas permanecem disponíveis no cadastro e na
conferência dos locais. A busca sempre usa a localização ativa cadastrada.

Alterar ou ativar um local não dispara uma busca imediatamente. A interface
mostra um aviso para pesquisar novamente; os eventos anteriores permanecem
visíveis até uma atualização.

### Captura de posição

O formulário começa por **Use autolocation** e apresenta nome do sítio, latitude,
longitude, **Altitude** (em metros) e **UTC offset** em linhas de uma lista, com
valores editáveis sem caixas aparentes. Nome e altitude permanecem editáveis em
qualquer modo. A altitude é opcional; precisão e origem não têm campos separados.
O botão **SAVE LOCATION** grava os dados do sítio.

**Use autolocation** faz uma captura da posição ao ser ativado. O pedido usa alta
precisão, tempo limite de 15 segundos e não aceita uma posição previamente
armazenada como resposta. As coordenadas ficam visíveis e somente para leitura
nesse modo; desativá-lo permite edição manual.

Durante a captura, salvar fica desabilitado. Após o retorno, uma mensagem informa
a precisão disponível. É necessário revisar o nome e salvar. A captura não altera
o UTC offset escolhido pelo usuário.

Um sítio salvo guarda uma posição fixa. Reabrir um sítio obtido por geolocalização
não faz outra captura nem acompanha o deslocamento do aparelho. Para atualizar a
posição, desligue e religue **Use autolocation** no editor e salve novamente.
Respostas atrasadas são ignoradas ao desativar o modo ou sair do editor.

Se houver recusa de permissão, erro ou timeout, o formulário volta ao modo manual
e explica o motivo. Em endereços HTTP de rede, como `http://192.168.1.25:8000`,
a captura é bloqueada: use coordenadas manuais. A geolocalização exige contexto
seguro, como HTTPS ou localhost, além da permissão do navegador.

Cadastros existentes são mantidos. Ao editar um sítio antigo que usa um fuso
regional manual, esse fuso aparece como opção adicional e pode ser preservado.

## Períodos e fusos horários

| Opção | Intervalo solicitado |
| --- | --- |
| **NEXT 24H** | Do instante da consulta até 24 horas depois |
| **NEXT WEEK** | Do instante da consulta até 7 dias depois |
| **NEXT MONTH** | Do instante da consulta até 30 dias depois |
| Datas personalizadas | Dias de calendário definidos pelo usuário, no fuso da localização |

**NEXT MONTH** representa 30 dias, não um mês de calendário. Os períodos relativos
são calculados no servidor em UTC. As datas ficam fixas enquanto as páginas da
mesma busca são carregadas, evitando que o intervalo avance entre requisições.

Para um intervalo personalizado, o servidor transforma a meia-noite da data
inicial e a meia-noite seguinte à data final em limites UTC. Assim, uma busca com
as duas datas iguais solicita um dia de calendário completo no fuso escolhido.
Datas inicial e final são obrigatórias nesse modo, e a final não pode ser anterior
à inicial.

O fuso **Auto** de uma localização usa o fuso do dispositivo no momento do cadastro
ou da edição. Ele não identifica o fuso geográfico das coordenadas. Para uma
localização remota, selecione um **UTC offset** fixo, de `UTC-12:00` a `UTC+14:00`,
com opções de horas inteiras. Offsets fracionários de sítios já cadastrados são
preservados ao editar esses locais. O offset fixo vale tanto para a apresentação em LT
quanto para a interpretação das datas personalizadas e não muda com horário de
verão. Auto e os fusos regionais dos cadastros antigos mantêm as regras regionais.
O rótulo Auto informa que a referência é o dispositivo; não há busca de cidade,
mapa ou identificação geográfica do fuso.

A preferência **UTC/LT** altera a apresentação dos horários. **LT** usa o fuso
salvo na localização ativa. Essa preferência não altera a interpretação das datas
personalizadas, que continuam usando o fuso da localização mesmo quando a
exibição está em UTC.

## Filtros de busca

Os filtros são enviados ao Portal pelo servidor Python. A interface não calcula
trajetórias, circunstâncias locais ou previsões de ocultação.

| Filtro | Valor inicial | Comportamento |
| --- | --- | --- |
| Latitude e longitude | Sem valor inicial | Coordenadas do local ativo |
| Raio de busca | 100 km | Controle de 10 a 500 km no modo métrico |
| Magnitude estelar máxima | 15 | Limite de magnitude G |
| Incerteza máxima | 200 km | Limite de incerteza da aproximação mínima em quilômetros |
| Queda de magnitude mínima | Sem restrição | **Any** ou valores de 1 a 24 mag |
| Duração mínima | Sem restrição | Segundos |
| Diâmetro mínimo | Sem restrição | Quilômetros |
| Diâmetro máximo | Sem restrição | Quilômetros |
| **Night-side only** | Ativado | Envia `nightside=true` ao Portal |

No sistema imperial, o raio e a incerteza são apresentados em milhas e convertidos
para quilômetros antes da consulta. O diâmetro permanece em quilômetros, assim
como a velocidade nos detalhes permanece em km/s e a distância geocêntrica em UA.
A conversão do controle de raio pode arredondar valores.

Filtros opcionais vazios não são enviados à API. A interface também impede uma
busca com diâmetro mínimo maior que o máximo.

## Telas e navegação

A navegação inferior tem quatro itens: **Home**, **List**, **Search** e
**Your Events**. Search é uma página da área central, como a List, mantendo o
cabeçalho e o menu inferior visíveis. Os filtros são preservados ao alternar entre
as abas. Ao enviar uma busca, a aplicação abre a List e apresenta os resultados. Os detalhes são abertos pelo cartão da Home ou por
um evento da List, que permanece destacada enquanto os detalhes estão visíveis.
Na Home e na List, Details abre em um painel que sobe a partir da base e
ocupa 90% da altura disponível. A lista mantém sua posição de rolagem. O painel
fecha pelo **×** superior direito, por Escape, pelo fundo externo ou por gesto
para baixo. Arrastar pela alça superior sempre permite fechá-lo; no conteúdo,
o gesto só fecha quando a rolagem já está no topo. Movimentos curtos voltam à
posição original. O foco fica no painel enquanto aberto e retorna ao evento
ao fechar, retornando à Home ou à List conforme a origem. O painel tem uma única
moldura, sem título adicional, e um botão de fechar discreto.

O painel de detalhes não tem desenho: no modo Local, a probabilidade de
ocultação aparece em branco à direita do nome, quando o cálculo está disponível.
Ela não se repete no corpo nem aparece no modo Geocentric.
Na Home, o card não tem desenho: a data e o horário geocêntrico com ícone ficam
a mesma linha do nome quando há espaço e passam para baixo em telas estreitas.

### Home

Apresenta uma visão geral com a quantidade de eventos futuros e um cartão em
destaque para a próxima previsão: objeto, classificação dinâmica, data, horário
geocêntrico em UTC/LT, sítio ativo e contagem regressiva. Dias, horas, minutos e
segundos aparecem separados; o campo de dias só aparece quando necessário.
Tocar no cartão abre Details. Magnitude Gaia G e duração máxima ficam dentro do
próprio cartão, em duas colunas. Queda de magnitude e incerteza da trajetória
continuam disponíveis em Details. Valores ausentes permanecem indisponíveis.

**Next in line** mostra até três eventos seguintes em ordem cronológica, com
atalhos para seus detalhes e para a lista completa. A seção informa quantos
outros eventos carregados ocorrem nas próximas 24 horas. Quando não há eventos
seguintes, oferece um atalho para ajustar a busca. À esquerda do contador de eventos, a Home mostra **Last search** com o horário
da consulta e inclui a data quando ela é de outro dia. Durante consultas, mostra
**Searching…**; após falhas, **Update failed · Showing previous results**; sem
consulta concluída, **No search yet**. Uma falha sem resultados anteriores mostra **Search failed**.

A contagem regressiva atualiza apenas os números a cada segundo, preservando foco e rolagem.
Quando a previsão em destaque passa, Home seleciona a próxima disponível sem
remover resultados da List. Sem eventos futuros, um evento selecionado válido
pode aparecer como **LAST LOADED EVENT**, com indicação de que já passou e sem
contagem regressiva. Sem previsões válidas, a página oferece iniciar uma busca.

### List

Mostra todos os eventos carregados, com data, nome, horário, magnitude G, queda de
magnitude e duração. Os filtros selecionados aparecem em etiquetas acima da lista.

O botão de ordenação alterna entre:

- Data crescente.
- Magnitude estelar crescente.
- Queda de magnitude decrescente.
- Duração decrescente.

A ordenação é feita no navegador e não gera outra consulta. Tocar numa linha abre
os detalhes. Não existe paginação visual: todas as linhas são renderizadas.

### Details

Mostra o nome, a classificação dinâmica, a posição do evento na lista carregada e
um seletor **Local | Geocentric**. Ao abrir um evento pela Home ou pela List,
**Local** fica selecionado por padrão.

Os rótulos e valores das circunstâncias ficam na mesma linha quando há espaço,
com o valor à direita. Textos longos ou telas estreitas passam o valor para baixo
do rótulo, sem cortar a informação.

**Local** identifica o sítio ativo pelo nome e apresenta o instante de maior
aproximação nesse sítio, a probabilidade de ocultação, a duração prevista,
a distância ao centro da sombra em km ou milhas e em σ, a elevação e o azimute
da estrela, e as elevações do Sol e da Lua. Os valores são calculados no navegador
com o módulo descrito abaixo, usando o evento e a trajetória obtidos da API.

O instante local é uma circunstância do sítio; não significa obrigatoriamente
horário LT. A preferência **UTC/LT** continua controlando como todos os instantes
são apresentados nas duas abas. Unidades e formato de data/hora também são
respeitados. A data da consulta salva não muda ao carregar detalhes.

Trocar o sítio ativo recalcula as circunstâncias do evento aberto e atualiza seu
nome. Editar suas coordenadas ou excluir o sítio ativo também atualiza Details.
Essas ações não disparam uma nova busca da lista de eventos. A lista continua
sendo a da consulta anterior até que o usuário envie outra busca.

Se a estrela estiver abaixo do horizonte, a aba Local explica que o evento não é
visível e mostra as posições no céu, sem apresentar probabilidade ou duração de
uma observação. Se o sítio estiver fora da faixa nominal da sombra, o campo
**Predicted duration** mostra **Site outside the nominal shadow path**; ainda
pode existir probabilidade por causa das incertezas.
Diâmetro ou incerteza ausentes são explicados, com `—` nos campos dependentes.
Sem sítio ativo, há um atalho para escolher/cadastrar uma localização. Eventos
de demonstração não recebem cálculos locais nem consultas remotas de detalhes.

A interface indica carregamento. Em falhas, oferece **TRY AGAIN**; uma falha na
trajetória não bloqueia a aba Geocentric. A repetição solicita somente os recursos
que falharam, exceto quando os dados recebidos impediram o próprio cálculo.
Respostas atrasadas de outro evento não substituem os detalhes atuais.

**Geocentric** mantém os parâmetros gerais disponíveis:

- Instante da aproximação mínima.
- Ascensão reta e declinação da estrela em ICRF, usando os campos catalogados e,
  na ausência deles, os campos com movimento próprio.
- Aproximação mínima em segundos de arco e ângulo de posição em graus.
- Velocidade em km/s e distância geocêntrica em UA.
- Magnitude estelar Gaia e queda de magnitude.
- Incerteza temporal em segundos e espacial em km ou milhas.
- Separação da Lua, fração iluminada da Lua e elongação solar.
- Data de criação da previsão e origem/versão das efemérides.

A data de criação é apresentada em UTC, independentemente da preferência UTC/LT.
Quando existe um identificador real, o link **OPEN ON SOLAR SYSTEM PORTAL** abre a
página do evento no Portal. Eventos de demonstração não têm esse link habilitado.

### Módulo de circunstâncias locais

`public/dashboard/local-circumstances.js` fornece a função ES module
`calculateLocalCircumstances(event, site, pathsData)`. Ela calcula as circunstâncias
para as coordenadas de um sítio, sem mapa, DOM, consultas de rede ou dependências
externas. A aba Local em Details carrega o módulo quando necessário e usa essa
função para calcular as circunstâncias do sítio ativo.

Exemplo em um script com `type="module"`, relativo à pasta `dashboard`:

```js
import { calculateLocalCircumstances } from './local-circumstances.js';

// event: evento completo da API; pathsData: resposta de get_occultation_paths.
const site = { latitude: -25.09, longitude: -50.19 };
const result = calculateLocalCircumstances(event, site, pathsData);
if (result.ok) {
  const c = result.circumstances;
  console.log(new Date(c.midTimeMs).toISOString());
  console.log(c.probabilityPercent, c.durationSec, c.starAboveHorizon);
} else {
  console.error(result.reasons);
}
```

Para usar a mesma distância do popup do Portal, é necessário fornecer a trajetória
central em `pathsData.central_path_latitude` e
`pathsData.central_path_longitude`. Os campos `datetime` e `diameter` dessa
resposta têm prioridade sobre os do evento, como no Portal. Se `pathsData` for
omitido, a função usa a distância no plano da sombra, identifica o método em
`distanceMethod` e retorna o aviso `central-path-unavailable`. Essa alternativa
pode produzir distâncias, durações e probabilidades diferentes do popup.
Uma trajetória fornecida com dados inválidos produz erro, sem substituição silenciosa.

O evento precisa incluir o instante com fuso explícito, coordenadas estelares em
graus decimais (`ra_star_with_pm`/`dec_star_with_pm`, ou
`ra_star_deg`/`dec_star_deg`), velocidade, distância geocêntrica, aproximação
mínima e ângulo de posição. Os campos `off_ra`, `off_dec`, `pmra`, `pmdec`,
`diameter_err_min` e `diameter_err_max` são considerados quando disponíveis.
Diâmetro físico em km e `closest_approach_uncertainty_km` permitem calcular
duração e probabilidade. O snapshot compacto da busca não preserva todos esses
campos; Details obtém os campos adicionais em `/api/events/{id}` e a trajetória
em `/api/events/{id}/paths`. O módulo matemático não faz consultas por conta própria.

O resultado contém `ok`, `reasons`, `warnings` e `circumstances`. Quando `ok` é
falso, `circumstances` é `null`. Quando o cálculo é possível, os campos são:

| Campo | Significado/unidade |
| --- | --- |
| `midTimeMs` | Instante local de maior aproximação, em Unix ms; a apresentação em UTC/LT fica a cargo da interface |
| `durationSec` | Duração prevista da corda em segundos; `null` sem diâmetro ou fora da faixa nominal |
| `distanceKm` | Distância lateral com sinal em km; o popup apresenta seu valor absoluto |
| `probabilityPercent` | Probabilidade de ocultação nesse sítio, de 0 a 100, ou `null` sem os dados necessários |
| `sigmaKm` | Incerteza combinada do centro da sombra e do raio, em km, ou `null` |
| `deltaSigma` | Distância absoluta dividida por `sigmaKm`, ou `null` |
| `starElevationDeg`, `azimuthDeg` | Elevação e azimute da estrela, em graus |
| `sunElevationDeg`, `moonElevationDeg` | Elevações do Sol e da Lua, em graus |
| `twilight` | `daylight`, `twilight` ou `night`, seguindo os limites 0° e −18° do Portal |
| `starAboveHorizon` | Se a estrela está acima do horizonte; a interface deve considerar esse indicador ao apresentar a observabilidade |
| `distanceMethod` | `central-path` ou `shadow-plane` |

As rotinas matemáticas foram preservadas a partir do LIneA TNO, commit
`2cc13a21946d4e44753cc9f04b3624d4cb67b566`, com licença e origem em
`public/dashboard/vendor/linea-occultation/`. A adaptação reproduz o cálculo de
`localCircumstancesHelper.js` e os ajustes de `Map2DView.js`. Os testes comparam
cinco casos com resultados obtidos executando o código original desse commit.
Isso verifica compatibilidade com essa implementação, não uma validação
astronômica independente das aproximações adotadas pelo Portal.

Há tratamentos adicionais para entradas inválidas e dados incompletos:
diâmetro ausente não vira duração/probabilidade zero; incerteza ausente ou nula
não vira probabilidade zero; uma duração obtida no plano da sombra não é mantida
quando a trajetória central indica um sítio fora dos limites do corpo.
Não se usa `probability_of_centrality` como probabilidade local nem
`apparent_diameter` como diâmetro físico, pois esse campo da API é angular.

A altitude do sítio não entra no algoritmo original. Se fornecida, o módulo
retorna `altitude-ignored`. As posições do Sol e da Lua usam as aproximações
do Portal. Resultados abaixo do horizonte continuam disponíveis com
`starAboveHorizon: false`; no Portal, a interface esconde esses valores.
O cálculo não altera o evento, o sítio ou a trajetória recebidos.

### Your Events

A aba existe, mas mostra **Under development**. Ainda não há favoritos, seleção
manual de eventos salvos ou gerenciamento de uma coleção de observações.
O snapshot automático dos resultados, descrito abaixo, é um recurso separado.

## Preferências

Os grupos de opções em Details, período da busca, UTC/LT, ordem da data,
formato da hora, unidades e atualização automática compartilham o mesmo estilo:
fundo único arredondado, opções sem borda interna e seleção com preenchimento
suave na cor do tema. O estado selecionado também é anunciado por leitores de
tela. A atualização automática organiza suas seis opções em duas colunas;
em telas de até 380 px, os três formatos de data ficam em uma coluna para
preservar a legibilidade dentro do Settings.

O Menu abre da direita para a esquerda e deixa uma faixa de 48 px à esquerda.
Também pode ser fechado deslizando para a direita, preservando a rolagem vertical.
A página principal usa o título Menu sem seta; as subpáginas mantêm a seta de voltar.
Clique ou toque nessa área externa escurecida para fechar o painel, inclusive
quando estiver nas páginas de localizações ou no editor de um sítio.

A página **Search** não usa painel lateral nem fundo escurecido. Para sair dela,
selecione outra aba no menu inferior. O formulário tem rolagem própria para
acessar todos os filtros e o botão de pesquisa.

| Preferência | Opções | Padrão |
| --- | --- | --- |
| Tema | Escuro com destaques alaranjados ou claro com destaques azuis | Escuro |
| Horário apresentado | UTC ou LT | UTC |
| Ordem da data | Dia/mês/ano, mês/dia/ano ou ISO | Dia/mês/ano |
| Formato da hora | 24 ou 12 horas | 24 horas |
| Unidades | Métricas ou imperiais | Métricas |
| Atualização automática | Desativada ou a cada 1, 3, 6, 12 ou 24 horas | A cada 1 hora |

Os rótulos de formato de data indicam a ordem dos componentes. Em várias telas,
os modos dia/mês/ano e mês/dia/ano apresentam o mês abreviado em inglês; o modo
ISO usa `YYYY-MM-DD`.

A aplicação tenta manter a tela ligada por Screen Wake Lock e repete a tentativa
quando a página volta a ficar visível. Falhas desse recurso são ignoradas e o
funcionamento depende do navegador.

## Atualização, persistência e falta de conexão

### Atualização dos eventos

O cabeçalho mostra o nome da página atual à esquerda (Overview, List, Search ou
Your Events). O ícone **Menu** à direita abre as configurações. A barra permanente
de sítio e data da busca foi removida. O sítio continua disponível no card da
Home, na busca e nos detalhes locais. O instante da consulta permanece salvo
internamente e é preservado quando uma atualização falha.

O Portal pode omitir eventos de dias posteriores em consultas geográficas de
vários dias. Nos modos direto e proxy, a interface fixa o intervalo no início da
busca e consulta dias UTC completos em lotes de até dois dias simultâneos.
Cada dia possui paginação própria. A lista inclui somente instantes a partir
do início escolhido e anteriores ao fim, sem duplicar a meia-noite. Uma busca
de 24 horas pode consultar dois dias e uma de 30 dias, até 31. O contador indica quantos dias UTC foram consultados. A API Python
continua aceitando consultas individuais por intervalo.

Cada busca consulta o intervalo completo e substitui a lista anterior quando
concluída com sucesso. Não há atualização incremental baseada na data do último
evento. Se o evento selecionado continuar presente numa repetição da mesma busca,
a seleção é preservada pelo identificador.

Na abertura da página:

1. A aplicação restaura preferências, locais e tema.
2. Se houver um snapshot não vazio, mostra os eventos armazenados.
3. Se esse snapshot for de outro dia no fuso configurado, ou não tiver data de
   sincronização, inicia uma atualização em segundo plano.
4. Sem snapshot restaurável, tenta buscar eventos, desde que existam coordenadas.
5. Enquanto a página estiver aberta, usa o intervalo de atualização configurado.

Desativar a atualização automática desliga o temporizador. Isso não impede uma
busca manual nem a atualização de abertura de um snapshot de outro dia. Um
snapshot vazio não é restaurado como uma busca já concluída e leva a uma nova
tentativa na abertura.

Os temporizadores dependem da execução da página pelo navegador. Não há serviço
de atualização permanente com a aplicação fechada. O evento de retorno da conexão
atualiza o indicador de estado, mas não dispara uma busca imediatamente.

### Armazenamento no navegador

A aplicação usa três chaves de `localStorage`:

| Chave | Conteúdo |
| --- | --- |
| `occ-phone-settings` | Locais, local ativo, filtros, período, fuso, formatos, unidades, ordenação e atualização automática |
| `occ-phone-snapshot` | Última lista de eventos, índice selecionado, data de sincronização e chave da busca |
| `occ-color-theme` | Tema claro ou escuro |

Não há conta de usuário, sincronização entre dispositivos ou gravação desses dados
em banco no servidor. O armazenamento pertence à origem acessada no navegador:
mudar o IP, a porta ou usar `localhost` em lugar do IP pode abrir um conjunto
separado de preferências. Limpar os dados do site remove essas informações.

### Busca vazia e erros

| Situação | Comportamento |
| --- | --- |
| Busca completa com eventos | Substitui a lista e salva o snapshot |
| Busca completa sem eventos | Mostra o estado vazio; não insere demonstrações |
| Falha com eventos já carregados | Preserva a lista anterior e sinaliza que a atualização falhou |
| Falha sem eventos carregados | Exibe a falha e oferece nova tentativa sem criar eventos |
| Falha em uma página intermediária | Rejeita a busca inteira; não publica nem armazena em cache o resultado parcial |

O navegador descarta snapshots antigos que contenham eventos de demonstração,
preservando os locais e filtros salvos. Falhas de busca exibem um aviso persistente na Home
e na List com a mensagem retornada pelo servidor e um botão **Retry**. Respostas
inválidas não são interpretadas como buscas vazias e não apagam eventos reais.

A reabertura offline usa os arquivos do service worker e o snapshot do navegador.
Limpar os dados do site apaga esses dados e as preferências.

## Integração com a API do LIneA

Fluxo no modo padrão `proxy`

```text
Navegador
   └── GET /api/events?... no servidor local
          └── consultas paginadas ao Solar System Portal
                 └── resposta única com os eventos compactados

Ao abrir Details
   ├── GET /api/events/{id} → dados do evento no Portal
   └── GET /api/events/{id}/paths → trajetória central no Portal
          └── cálculo local no navegador para o sítio ativo
```

O endereço remoto está definido em `API_URL`, dentro de `server.py`:

```text
https://solarsystem.linea.org.br/api/occultations/
```

O modo direto em `api.js` usa o mesmo endereço remoto. A configuração da
origem do proxy e do CORS está descrita em **PWA e hospedagem**.

### Parâmetros da API local

| Parâmetro local | Parâmetro enviado ao Portal | Regras no servidor |
| --- | --- | --- |
| `latitude` | `latitude` | Obrigatório, de −90 a 90 |
| `longitude` | `longitude` | Obrigatório, de −180 a 180 |
| `period` | Limites `date_time_after` e `date_time_before` | `next24h`, `nextweek` ou `nextmonth`; prevalece sobre datas personalizadas |
| `date_from`, `date_to` | Limites `date_time_after` e `date_time_before` | Par obrigatório no modo personalizado, em `YYYY-MM-DD` |
| `timezone` | Usado na conversão das datas | Identificador IANA ou offset `UTC±HH:MM`; padrão UTC quando ausente |
| `radius` | `location_radius` | Padrão 100; limitado a 1–2.000 km |
| `magnitude` | `magnitude_max` | Padrão 15; limitado a −10–30 |
| `uncertainty` | `closest_approach_uncertainty_km_max` | Padrão 200; limitado a 0–100.000 km |
| `magnitude_drop` | `magnitude_drop_min` | Opcional; de 1 a 24 |
| `event_duration` | `event_duration_min` | Opcional; de 0 a 100.000 segundos |
| `diameter_min` | `diameter_min` | Opcional; de 0 a 1.000.000 km |
| `diameter_max` | `diameter_max` | Opcional; de 0 a 1.000.000 km |
| `nightside` | `nightside` | Padrão verdadeiro; aceita `1`, `true`, `yes` e `on` como verdadeiros |
| `limit` | `pageSize` | Padrão 50; limitado a 1–100 eventos por página, sem limitar o total da busca |
| `after` | Pode elevar `date_time_after` | Compatibilidade com consultas incrementais antigas; exige data/hora ISO com fuso e não é usado pela interface atual |

Para `radius`, `magnitude`, `uncertainty` e `limit`, o servidor usa o padrão se o
valor não puder ser convertido e limita valores numéricos ao intervalo permitido.
Os filtros opcionais fora da faixa geram erro de validação. Os limites do backend
são mais amplos que alguns controles da interface.

O servidor sempre solicita ordenação por `date_time`. Sem período reconhecido nem
datas personalizadas, utiliza as próximas 24 horas.

### Paginação

A resposta paginada esperada tem este formato:

```json
{
  "count": 119,
  "pageParam": 1,
  "next": 2,
  "previous": null,
  "results": []
}
```

Nesse exemplo, `results` representa a lista de eventos da página; foi omitida
para destacar os metadados. O campo `pageParam` informa a página recebida; para
pedir uma página, o parâmetro de consulta é `page`, por exemplo `page=2`.

O servidor começa na página 1 e segue o número indicado por `next` até receber
`next: null`. Os filtros e os limites de data permanecem iguais em todas as
requisições. As páginas são carregadas sequencialmente e os campos dos eventos
são compactados à medida que chegam.

A implementação verifica página recebida, avanço da paginação, consistência de
`count` e quantidade total recebida. Respostas incompatíveis ou contagens que
mudam durante a busca geram erro, solicitando uma nova tentativa. Também aceita
uma lista sem paginação ou uma resposta com `data` contendo uma lista.

Não há teto global de eventos nem de páginas na busca. Intervalos com muitos
resultados podem demorar e consumir mais memória no servidor e no navegador.
A interface recebe o resultado somente depois que todas as páginas terminam;
não há indicador de progresso por página nem cancelamento de busca na interface.

### Cache e tempos de espera

O servidor mantém em memória respostas completas por até 10 minutos, usando a URL
remota da busca como chave. O cache é compartilhado entre as threads do processo,
protegido por um lock no acesso ao dicionário, e desaparece ao encerrar o servidor.

Períodos relativos incluem o instante exato da consulta na URL. Por isso,
repetições desses períodos geralmente produzem chaves diferentes e não reaproveitam
o cache. Buscas personalizadas idênticas podem reutilizá-lo.

Cada requisição remota usa timeout de 45 segundos. Não há limite de tempo global
para a soma das páginas. Se uma consulta diária retornar HTTP 504 ou um erro de gateway 502 transitório, o navegador
aguarda o fim do par e tenta novamente só o dia que falhou, uma vez. Se persistir,
a busca continua nos demais dias, exceto quando as duas datas de um lote falham
mesmo após a repetição. A tela informa as datas UTC afetadas e oferece **Partial
results** com nomes e horários dos eventos dos dias completos. Essa prévia não
substitui a lista anterior nem entra no snapshot. **Retry** com os mesmos filtros reaproveita até 32 dias
completos por até 10 minutos na mesma sessão. A lista só muda quando todos os dias
forem recebidos. O cache do servidor mantém até 32 entradas e descarta
as vencidas na próxima gravação.

Os dados individuais de cada evento e sua trajetória também usam cache de
10 minutos no servidor, em entradas independentes da busca paginada. O servidor
consulta `/api/occultations/{id}/` e
`/api/occultations/{id}/get_occultation_paths/` no Portal. Respostas inválidas e
falhas não são armazenadas. O identificador é validado antes de montar essas URLs.
A resposta de trajetória preserva somente o instante, o diâmetro, a linha central
e um eventual aviso; as outras faixas usadas pelo mapa não são transferidas.

No navegador, os detalhes ficam em memória por até 10 minutos, com limite de
30 eventos/revisões. Reabrir uma aba ou trocar de sítio reutiliza os dados
disponíveis; os resultados matemáticos são reutilizados para as mesmas
coordenadas. Uma revisão dos campos do evento ou o vencimento do cache provoca
novo carregamento. Esses dados e resultados locais não entram no snapshot do
`localStorage`, e desaparecem ao recarregar a página. A aba Geocentric pode
mostrar os dados da lista enquanto os detalhes são atualizados ou em caso de falha.

### Rotas locais e respostas

| Rota | Resposta |
| --- | --- |
| `GET /` | Interface principal |
| `GET /index.html` | HTML da interface |
| `GET /app.js`, `GET /styles.css` | Arquivos da interface |
| `GET /api/health` | `{"ok": true}`; verifica o servidor local, não a disponibilidade do Portal |
| `GET /api/events?...` | Resultado completo da consulta |
| `GET /api/events/{id}` | `event` com campos gerais e os parâmetros necessários ao cálculo local, além de `cached` e `source` |
| `GET /api/events/{id}/paths` | `paths` com a trajetória central, além de `cached` e `source` |

Exemplo de resposta local para uma busca vazia:

```json
{
  "events": [],
  "count": 0,
  "pages": 1,
  "cached": false,
  "source": "LIneA Solar System Portal"
}
```

`count` informa quantos eventos foram recebidos e `pages`, quantas páginas foram
carregadas. `cached` indica reaproveitamento da resposta completa em memória.
Cada evento contém um subconjunto dos campos do Portal: identificação, instante,
fotometria, geometria, incertezas, efemérides, diâmetro, classificação dinâmica e
coordenadas estelares. A lista exata fica na função `compact()` de `server.py`.

Erros da API local usam um objeto `{"error": "mensagem"}`. O servidor distingue
validação (`400`), falhas de serviço remoto ou paginação (`502`), timeout (`504`)
e erros inesperados (`500`). A interface mantém os eventos anteriores quando
possível e registra detalhes do erro no console do navegador.

## Testes

Execute os comandos a partir da raiz do projeto.

### Servidor e paginação

```bash
python3 -m unittest discover -s tests -v
```

Com GJS instalado, `test_api.py` também executa `test_api.js` para comparar os dois modos com os mesmos dados, incluindo a mudança de horário de verão.

Os testes Python cobrem:

- 119 eventos distribuídos em três páginas, incluindo eventos com o mesmo instante.
- Preservação dos filtros e dos limites de um dia distante no futuro.
- Limites fixos durante a paginação de períodos de 24 horas, 7 e 30 dias.
- Respostas vazias e formatos sem paginação.
- Paginação inválida, resposta da página errada e contagens inconsistentes.
- Falha na segunda página sem gravação de resultado parcial no cache.
- Reutilização de uma resposta completa no cache.
- Respostas do endpoint local com metadados e erro HTTP para resultado incompleto.
- Dias completos em offsets UTC fixos, incluindo frações de hora e os limites −12/+14.
- Regras sazonais de fusos regionais e rejeição de offsets inválidos.
- Dados adicionais do evento e trajetória, cache independente, repetição após
  falha de trajetória, rejeição de respostas inválidas e validação de identificadores.

### Lógica de atualização da interface

Os testes JavaScript usam GJS 1.72 ou superior, uma dependência apenas de teste:

```bash
gjs tests/test_refresh.js
gjs tests/test_home.js
gjs tests/test_locations.js
gjs -m tests/test_local_circumstances.js
gjs -m tests/test_event_details.js
```

`test_refresh.js` executa a função real `refreshEvents()` com DOM e transporte HTTP simulados e
verifica substituição de snapshots parciais, datas futuras, ausência de cursor
incremental, preservação da seleção, manutenção dos dados em falhas e busca vazia
sem demonstrações.

`test_home.js` verifica ordem cronológica, índices dos eventos, prévia dos três
seguintes, contagem de 24 horas, avanço após um evento passar, dados vazios ou
datas inválidas, preservação da lista e divisão do contador em dias/horas/minutos/segundos.

`test_locations.js` verifica cadastro manual, captura única de posição,
preservação do nome e offset, erros de permissão, cancelamento de respostas
atrasadas, compatibilidade com sítios antigos e formatação de offsets fixos.

`test_local_circumstances.js` importa o módulo ES e compara instante, duração,
distância, probabilidade e posições no céu com cinco referências fixas do código
original do LIneA. Também verifica dados ausentes, entradas inválidas, estrela
abaixo do horizonte, cruzamento do antimeridiano, os dois sinais de velocidade,
altitude ignorada e preservação das entradas.

`test_event_details.js` exercita o carregamento real de Details com transporte
simulado: cálculo para sítios diferentes, reaproveitamento de dados/resultados,
mudança da previsão, falha e repetição da trajetória, expiração do cache,
respostas atrasadas, sítio ausente e demonstrações sem cálculos.

Essas verificações são locais, sem consultas reais ao LIneA. Os testes GJS não
validam a renderização visual, permissões do navegador ou compatibilidade entre
sistemas operacionais.

### Verificação manual

1. Inicie o servidor e cadastre uma localização.
2. Busque um intervalo com resultados e confira **Home**, **List** e **Details**.
3. Repita com um único dia futuro e com um intervalo maior, verificando consultas
   que ultrapassem uma página.
4. Confira ordenação, seleção, UTC/LT, unidades, formatos e temas.
5. Recarregue a página e confira a restauração dos locais e resultados.
6. Simule indisponibilidade da consulta e confira a preservação dos dados.
7. Teste no dispositivo de destino; verifique GPS apenas em contexto seguro.

## Limitações atuais

- O servidor local usa HTTP. Para o Render, use a entrada WSGI com HTTPS da plataforma.
- A API é pública, sem autenticação ou limite de requisições por usuário.
- A aba **Your Events** está em desenvolvimento.

- Buscas grandes carregam todos os eventos em memória e renderizam a lista inteira.
- A busca de 30 dias pode levar vários minutos.
- Alguns formatadores numéricos convertem `null` em zero, podendo apresentar zero
  onde o Portal não forneceu um valor. O README descreve o comportamento atual;
  essa distinção ainda precisa ser tratada na interface.

O uso em Android, iOS, Windows, macOS e Linux depende de um navegador compatível
com os recursos web usados. Ainda não existe uma matriz de testes que certifique
cada combinação de sistema e navegador.
