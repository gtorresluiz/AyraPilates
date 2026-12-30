# Direção de design

Derivada de `references.md`. Proposta para aprovação na Fase 0; os valores finais de tipografia são decididos na Fase 1, com o teste lado a lado contra a logo vetorizada em `/dev/ui`.

## Conceito

**Arco e mola: um estúdio de creme, madeira e tinta onde tudo se move como no reformer, com resistência e controle, e volta ao lugar.**

As duas ideias vêm das referências, não de um repertório genérico de "bem-estar":

- **O arco** já existe duas vezes: nos três arcos do cartão da Mayara e nos três espelhos em arco da parede do estúdio. É a forma que liga a marca impressa ao espaço real. Outra clínica não tem esses espelhos.
- **A mola** é o que distingue o pilates de aparelho: o carrinho do reformer sai com esforço e volta controlado, sem bater. Isso vira a física de toda animação: sem quique, sem ultrapassar o destino, desaceleração longa.

## Paleta

Tokens semânticos (nomes finais no código) sobre valores de marca. Contrastes calculados contra o fundo creme `#F1F1E8`.

### Marca e espaço

| Token de marca | Hex | Origem | Uso |
|---|---|---|---|
| `creme` | `#F1F1E8` | Fundo da logo | Fundo principal do site e do admin claro |
| `tinta` | `#11100E` | Letras da logo | Texto, logo, filetes fortes. 16,7:1 |
| `tinta-suave` | `#57524B` | Derivado | Texto secundário. 6,8:1 |
| `areia` | `#EDE3D7` | Arco do cartão | Superfícies alternadas, faixas de seção |
| `argila` | `#D6B9AB` | Arco rosé do cartão | Planos de cor, fundo de imagem enquanto carrega, destaque decorativo. **Nunca como cor de texto sobre creme (1,6:1)**. Tinta sobre argila tem 10,3:1 |
| `madeira` | `#95623F` | Aparelhos MetaLife | Material do 3D e detalhes gráficos. Como texto, só em tamanho grande (4,5:1) |
| `madeira-700` | `#7A4A2C` | Derivado | Links e foco sobre creme (6,5:1) e sobre areia (5,8:1) |
| `grafite` | `#1E1D1B` | Estofados e tapetes | Fundo do rodapé e do tema escuro opcional do admin |
| `linha` | `#CFC8BA` | Derivado | Filetes decorativos e divisórias. **Não serve como borda de controle** |
| `linha-controle` | `#857D6E` | Derivado | Borda de campos e controles. 3,6:1 sobre creme, 3,2:1 sobre areia (WCAG 1.4.11) |

### Estado (admin e formulários)

Tons terrosos que conversam com a marca. Sempre acompanhados de ícone ou texto; a cor nunca é a única pista.

| Token | Hex | Contraste sobre creme |
|---|---|---|
| `sucesso` (musgo) | `#4A6347` | 5,8:1 |
| `alerta` (ocre) | `#8A5A12` | 5,2:1 |
| `erro` (terracota) | `#9E3B2C` | 5,9:1 |
| `info` (azul-ardósia) | `#3B5468` | 7,0:1 |

Status de agenda (`pending`, `confirmed`, `checked_in`, `completed`, `cancelled`, `no_show`, `expired`): cada um tem cor, **padrão de preenchimento** (sólido, tracejado, hachurado, vazado) e rótulo de texto. Assim a grade continua legível em impressão P&B e para quem não distingue cores.

Tema escuro (só admin, opcional): fundo `grafite`, texto `creme` (14,8:1), acento `argila` (9,1:1). Fica para o fim da Fase 4 se sobrar tempo; não é bloqueante.

## Tipografia

A logo é uma didone pesada de contraste extremo. O site não deve tentar imitá-la letra por letra (isso compete com a logo), mas precisa conversar com ela.

| Papel | Proposta | Por quê | Alternativa |
|---|---|---|---|
| Display (títulos grandes do site) | **Bodoni Moda** (OFL, variável com eixo de tamanho óptico) | No tamanho óptico grande os filetes ficam finos como os da logo; nos menores, engrossam e continuam legíveis no celular | Gloock |
| Texto e interface | **Hanken Grotesk** (OFL, variável) | Grotesca de desenho levemente geométrico que ecoa a tagline do cartão sem ser a Poppins. Tem algarismos tabulares, necessários na agenda e no financeiro. Não é a Inter | Schibsted Grotesk |

Regras:

- Títulos em caixa alta e baixa, peso médio, sem itálico decorativo e sem palavra em outra cor.
- Escala fluida com `clamp()`, razão 1,25 no celular e 1,333 no desktop. Display só a partir do `h2` no celular, para não estourar 360 px.
- Texto corrido com 17 px no celular, altura de linha 1,55 e medida máxima de 68 caracteres.
- Admin: só Hanken Grotesk, 14 a 15 px nas tabelas, algarismos tabulares em horários e valores.
- Fontes servidas localmente (`next/font/local`), com subconjunto latino, `font-display: swap` e métricas de fallback ajustadas para não causar CLS.

Decisão final na Fase 1, comparando em `/dev/ui` o "AYRA" vetorizado com os títulos nas duas opções.

## Grid e espaçamento

- Base de 4 px. Escala de espaço: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192.
- Site: 4 colunas no celular, 8 no tablet, 12 no desktop, com margem externa fluida (`clamp(20px, 5vw, 96px)`). Largura máxima de leitura de 1440 px; imagens podem sangrar até a borda.
- Composição **assimétrica**: texto ancorado em colunas 1 a 5 e imagem em 6 a 12, alternando. Nada de tudo centralizado.
- Filetes horizontais finos (`tinta`, 1 px) como estrutura, ecoando as travessas do "A" da logo. Eles separam e alinham, sem caixa em volta.
- Admin: grid denso de 8 px, barra lateral recolhível no desktop e navegação inferior no celular.

## Linguagem de forma

- **Arco**: só para enquadrar fotos reais do espaço e para o objeto 3D. Raio superior igual a metade da largura. É a forma especial e, por isso, rara: no máximo uma ou duas por tela.
- **Círculo de traço fino**: avatar, indicador de passo no agendamento e marcador de horário selecionado. Ecoa o círculo da logo.
- **Retângulo reto** para todo o resto: botões com raio de 2 px, campos com 2 px, nada de pílula. A suavidade vem do arco e da cor, não de arredondar tudo.
- **Sem sombras decorativas.** Elevação no admin só para camadas reais (menu, diálogo, arraste na agenda), com sombra curta e neutra.
- Nenhum card com borda por hábito. Quando um grupo precisa de contenção, usa fundo `areia` ou filete.

## Movimento

### Princípios

1. **Mola sem quique.** Toda transição espacial usa mola criticamente amortecida: chega devagar e para, como o carrinho do reformer voltando. Presets do Motion, a calibrar visualmente:
   - `spring.carriage`: transições espaciais do site (rigidez ~140, amortecimento ~26, massa 1, sem ultrapassar).
   - `spring.quick`: interações de interface do admin, equivalente a até 200 ms.
2. **Articulação vértebra a vértebra.** Quando vários elementos entram juntos, entram em sequência curta (35 a 50 ms entre eles) a partir de um ponto de origem, como a coluna rolando no *roll down*. Nunca o mesmo fade-up em todos os blocos.
3. **Respiração.** O único movimento contínuo do site é o 3D em repouso, num ciclo de cerca de 6 s (inspira e expira). Nada mais se mexe sozinho.
4. **Toda animação explica algo:** de onde veio (o "AYRA" da entrada vira o "AYRA" do cabeçalho), para onde vai (o horário escolhido sobe para o resumo), o que causou (o arrasto na agenda) ou o estado (pendente pulsa uma vez ao entrar, não para sempre).
5. Só `transform` e `opacity`. A máscara do arco usa `clip-path` com `inset`/`path` animado só quando suportado; caso contrário, o arco aparece pronto.

### `prefers-reduced-motion`

- Sem animação de entrada: a logo já está no cabeçalho.
- 3D parado em ângulo fixo; o arraste ainda gira, sem inércia.
- Transições viram fades de opacidade de até 150 ms.
- Revelações de foto aparecem prontas.

## Elemento assinatura: o arco que respira

As fotos reais do estúdio aparecem dentro de **arcos com a proporção dos espelhos da parede**. Ao entrar na tela, o arco abre de baixo para cima com a mola do reformer, como o espelho refletindo a sala aos poucos. Na página "Espaço", os três arcos lado a lado repetem a parede de espelhos e cada um mostra um ângulo diferente da sala.

O "AYRA" da entrada vive no mesmo sistema: as travessas finas do "A" e o pé do "R" são os primeiros traços a aparecer, como filetes. Esses filetes continuam na página como as linhas horizontais que estruturam o layout.

Teste da seção 10 do briefing: com a logo de outra clínica, o site perde os arcos dos espelhos, as fotos dos aparelhos MetaLife em madeira, a paleta tirada do cartão e os filetes que nascem do "A". Ele deixa de fazer sentido. É o resultado que buscamos.

## Entrada com a logo

Sequência (no máximo 1,8 s, uma vez por sessão via `sessionStorage`, interrompida por qualquer tecla, toque, rolagem ou movimento de ponteiro):

1. 0 a 0,35 s: os filetes do logotipo (travessas do "A", serifas) desenham-se da esquerda para a direita sobre o creme, em tamanho grande, alinhados à grade do hero.
2. 0,35 a 0,9 s: as hastes grossas preenchem em sequência, A, Y, R, A, como vértebras (`clip-path` ou `scaleY` com origem na base).
3. 0,9 a 1,8 s: o logotipo inteiro viaja com `spring.carriage` até a posição e o tamanho do cabeçalho, como elemento compartilhado (FLIP com `layoutId`). Um dos filetes continua e vira a linha inferior do cabeçalho.

Garantias:

- O HTML do hero (título, texto, botão de agendar, foto) é renderizado no servidor e fica visível por baixo desde o primeiro quadro. A camada da logo é `position: fixed`, `pointer-events: none` e `aria-hidden`. O elemento de LCP é a foto do hero ou o título, nunca a animação.
- A camada só é montada depois da hidratação. Sem JavaScript, não existe.
- O logotipo da entrada é o mesmo arquivo do cabeçalho (`/brand/ayra-wordmark.svg`, 24 KB, 10 KB comprimido), já em cache; não há SVG inline.

## Objeto 3D

**Proposta (com discordância parcial do briefing):** extrudar a palavra "AYRA" solta tende a ficar com cara de letreiro genérico, porque as serifas e os filetes finíssimos somem ou quebram na extrusão. Proponho extrudar o **emblema circular** como um medalhão: um disco espesso de material fosco cor creme, tipo gesso ou cerâmica sem esmalte, com o "AYRA" em **baixo-relevo** e o círculo fino como um friso. Continua sendo a logo extrudada do SVG, mas lida como objeto, com a luz rasante revelando os filetes pela sombra. É aí que a didone fica bonita.

- Implementado na Fase 2 com o relevo **saliente** e baixo (ver `plan.md`); a imagem estática vem de `pnpm medallion:capture`.
- Material: `MeshStandardMaterial` com rugosidade alta, cor `creme` levemente quente e uma textura de ruído sutil gerada (sem arquivo). Luz principal quente e rasante, que faz as letras aparecerem pela sombra, mais um preenchimento frio fraco, como a janela do estúdio.
- Comportamento: rotação lenta em respiração (cerca de 6 s por ciclo, ±12° em Y), resposta a arraste com inércia de mola (`spring.carriage`, sem girar indefinidamente) e leve inclinação acompanhando a rolagem.
- Posição: dentro de um arco na seção do espaço ou na do sobre, não no hero, para que o LCP e o primeiro paint não dependam dele.
- Plano B, se a captura não convencer: **o arco em madeira** (`madeira`, veio procedural) com a forma dos espelhos e espessura de um aparelho MetaLife. Testo os dois e mostro as capturas.

Regras técnicas: import dinâmico (`next/dynamic`, `ssr: false`) disparado por `IntersectionObserver` e `requestIdleCallback`. Imagem estática (AVIF renderizado do próprio modelo) no lugar até carregar e sempre que não houver WebGL, quando `navigator.connection.saveData` estiver ativo, `deviceMemory` for menor ou igual a 2 ou `hardwareConcurrency` menor ou igual a 4 com tela pequena. DPR limitado a `[1, 1.75]`. `frameloop="demand"` com pausa fora da tela e com a aba oculta. Um único `<Canvas>`, com geometria e material liberados no desmonte.

## Site público: organização proposta

| Página | Conteúdo | Observação |
|---|---|---|
| Início | Entrada com a logo. Hero com foto em arco à direita e, à esquerda, uma frase direta, o botão "Agendar avaliação" e o WhatsApp como link de texto. Depois: como é a primeira vez (avaliação, plano, sessões, numa linha do tempo com filetes), Pilates e Fisioterapia lado a lado, o espaço, a Mayara, materiais recentes, dúvidas, endereço. | Cada seção com uma estrutura diferente |
| Sobre | Mayara, formação e CREFITO, a história da Ayra | Depende de G-S1 a G-S5 |
| Pilates | O que é o pilates de aparelho, os aparelhos reais (fotos), turmas de até N, como funciona a avaliação | Sem promessa de resultado |
| Fisioterapia | O que é atendido, como é a sessão e a avaliação | Idem |
| Espaço | Os três arcos, os aparelhos, **como chegar** (endereço, mapa estático, referências, acessibilidade do prédio) | **Proponho juntar "Espaço" e "Contato"**: com pouco material, duas páginas ficariam ralas. O contato vai também para o rodapé |
| Materiais | Lista e páginas de artigo, exercício, PDF e vídeo | Começa vazia com estado vazio desenhado |
| Agendar | Fluxo de 5 passos | Ver abaixo |
| Dúvidas frequentes | Acordeão acessível | Também como `FAQPage` no schema.org, só com respostas reais |
| Privacidade, Termos | Texto jurídico legível | Rascunho a validar |

Agendamento: serviço → profissional ("qualquer" é o padrão e fica oculto enquanto houver uma só) → dia e horário (lista de horários por dia no celular, não calendário mensal) → contato (nome, telefone, e-mail e aceite dos termos; **nenhuma pergunta de saúde**) → confirmação com `.ics`, link seguro para remarcar e o aviso "aguardando confirmação" quando for manual. WhatsApp fixo no canto, discreto, que some durante o preenchimento do formulário para não cobrir o botão.

## Admin

Calmo, denso e rápido. Mesmos tokens, sem teatralidade.

- Fundo `creme` e superfícies brancas; `areia` para a linha selecionada; filetes `linha` entre linhas de tabela.
- Celular primeiro na tela **Hoje** e na visão de dia da agenda: lista vertical do dia com faixas de horário, e os botões de check-in e confirmar ao alcance do polegar (alvos de 44 px ou mais).
- Desktop: agenda em grade com colunas por profissional ou sala.
- Transições de até 200 ms. Nada de 3D nem de entrada.
- Sem scripts de analytics ou replay.

## Base do design system

- Tokens em CSS custom properties, expostos ao Tailwind v4 via `@theme`: cor, tipo, espaço, raio, elevação, duração e mola.
- Primitivos: Base UI (ADR-0008), estilizados do zero.
- `/dev/ui` com todos os componentes e estados (padrão, hover, foco, desabilitado, erro, carregando, vazio). A rota retorna 404 em produção (checagem de ambiente no servidor e exclusão do sitemap).
- WCAG 2.2 AA: foco visível em `madeira-700` com 2 px e deslocamento de 2 px, alvos de 24 px ou mais (44 px nas ações principais no celular), erros ligados aos campos com `aria-describedby` e resumo de erros no topo do formulário.

## Admin no celular (Fase 3, revisão por heurísticas)

Avaliação pelas 10 heurísticas de Nielsen, em 375 px. O que virou regra:

- **Barra de abas embaixo** (Hoje, Agenda, Pacientes; Equipe e Ajustes para a responsável): ao alcance do polegar, aba atual marcada por forma e cor (H1, H7). No computador, os mesmos links no topo, com a atual sublinhada.
- **Conteúdo na primeira tela** (H8): título e setas de período na mesma linha; visões em controle segmentado de largura total; ações secundárias (Turmas fixas, Bloqueios) como links.
- **Ação principal flutuante**: "Novo agendamento" fica fixo acima das abas no celular e volta ao fluxo normal no computador.
- **Escolher em vez de lembrar** (H6): profissionais em chips de um toque, com a atual marcada; na visão "Dia", uma faixa com os 7 dias da semana.
- **A semana no celular é lista**: todos os dias aparecem, dia livre diz "Nada marcado", hoje tem selo. A grade com arrastar fica para telas largas.
- **"Hoje" responde "o que agora?"** (H1): resumo do dia, selos "Agora" e "A seguir", pedidos pendentes e atalhos.
- **Ações que desfazem ficam recolhidas** (H5): cancelar inscrição, registrar falta e cancelar a sessão inteira pedem um toque para abrir, com o motivo junto. Os rótulos dizem o que cancelam (H2).
- **Nada de opacidade para indicar estado**: ela derruba o contraste. Cancelado e encerrado usam fundo areia e, no cancelado, nome riscado.
- **Datas abreviadas onde falta espaço** ("28 dez – 3 jan"), por extenso a partir de `sm`.
- Teste `tests/e2e-staff/mobile.spec.ts`: toda tela do admin em 375 px sem rolagem lateral, com axe e captura.
