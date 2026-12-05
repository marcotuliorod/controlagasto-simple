# Design system — padrão iOS (12/2026)

Redesign da redução de escopo (PR 1B). Referência visual, com todas as telas e o
protótipo navegável: https://claude.ai/artifact/6XoM9RHFPQSYLY9cQkJRDv. Substitui
o visual "vidro" (A2-P); as utilitárias de vidro continuam, com a tinta nova.
O texto das telas segue `docs/guia-de-linguagem.md`.

## Base
- **Fundo:** cinza agrupado do iOS no claro (`240 24% 96%`, #F2F2F7), preto no
  escuro; cartões e grupos em `bg-card` (branco / #1C1C1E). Sempre chapado: não
  use `bg-gradient-to-*` em página ou cabeçalho (`src/lib/visualHooks.test.ts`).
- **Fonte:** a do sistema (`--font-sans`: -apple-system, SF Pro, Segoe UI,
  Roboto…). Nenhuma fonte baixada.
- **Tamanhos (pt do iOS):** título grande 34/41 bold, título de barra 17
  semibold, corpo 17/22, secundário 15/20, nota 13/18. Valores em `tabular-nums`.
- **Medidas:** `--radius` 10px (controles), `--radius-card` 22px (grupos e
  cartões), `--control-h` 50px (botão principal). Alvo de toque ≥ 44px.
- **Áreas seguras:** `viewport-fit=cover`; `.app-topbar` soma
  `safe-area-inset-top`, `.app-bottom-nav` soma `safe-area-inset-bottom`.
- **Tokens:** todos em `src/index.css`, `:root` (claro) e `.dark` (escuro), como
  triplas HSL. Tailwind lê via `hsl(var(--x))` em `tailwind.config.ts`.

## Cores
| Uso | Classe |
| --- | --- |
| Texto principal / secundário | `text-foreground` / `text-muted-foreground` |
| Ação, link (azul do sistema) | `text-primary`, `bg-primary` + `text-primary-foreground` |
| Botão secundário "tingido" | `<Button variant="tinted">` (`bg-accent text-accent-foreground`) |
| Positivo (sobra, sucesso) | `text-success`, `bg-success/10` |
| Negativo (gasto acima, erro, excluir) | `text-destructive`, `bg-destructive/10` |
| Atenção | `text-warning`, `bg-warning/10` |
| Categorias / gráficos | `hsl(var(--chart-1…6))` |

Os tons de status são versões escurecidas (claro) ou clareadas (escuro) das
cores do sistema, para passar 4,5:1 como texto. **Não use classe de paleta
crua** (`text-green-500`, `bg-red-50`…): `visualHooks.test.ts` barra.

## Componentes
- `src/components/ui/button.tsx`: cápsula (`rounded-full`), 17 semibold, toque
  com `active:opacity-70`. Variantes `default` (preenchido), `tinted`,
  `outline`, `ghost` (texto azul), `destructive`, `link`.
- `src/components/ios/`:
  - `LargeTitle` — h1 da tela, com subtítulo e ação à direita.
  - `ListSection` + `ListRow` — lista agrupada (inset grouped). A linha com `to`
    vira link com seta; sem `to`, é estática. Separador de 0,5px entre linhas.
  - `SegmentedControl` — alterna visões do mesmo conteúdo (`role="tablist"`).
  - `StatTile` — número pequeno com rótulo (Raio-X). Em grupo, dentro de
    `.raio-x-stats` (grid `auto-fit minmax(min(100%, 9rem), 1fr)`): quebra em
    uma coluna antes de um valor de cinco dígitos estourar o cartão.
- Botão cheio no tema escuro: o texto é **escuro** (`--primary-foreground:
  208 100% 12%`, 6,22:1 sobre `#4DA3FF`). O protótipo usa branco (2,63:1,
  reprova); não "corrija" de volta ao copiar o protótipo.
- Gráficos: barras em CSS (`div` com largura em %), sem biblioteca de
  gráfico. O recharts saiu com os relatórios.
  - `CategoryDot` — ponto de cor; o nome da categoria sempre ao lado.
- `BottomNav`: cápsula flutuante com 4 abas (Raio-X, Importar, Gastos,
  Educadora); aba ativa em `bg-accent text-primary`. Lista exportada em
  `TAB_ITEMS`.

## Vidro
Só em superfícies que flutuam sobre conteúdo: barra superior, barra de abas,
sheets, diálogos, popovers (`.glass-strong`). `.glass` e `.glass-soft` ficam para
destaques pontuais. Dado financeiro sempre em superfície sólida (`bg-card`).
Fallback opaco automático sem `backdrop-filter`, com
`prefers-reduced-transparency` ou `prefers-contrast: more`.

## Contraste
`src/lib/glassContrast.test.ts` lê `:root`/`.dark`, compõe o vidro sobre
background/card/muted e exige ≥ 4,5:1 para texto, primária, status e botões. Ao
mudar um token, rode `npx vitest run src/lib/glassContrast.test.ts`.

## Ganchos de layout
`app-main`, `app-topbar`, `app-bottom-nav`, `chat-page`, `command-root`,
`card-surface`. Cada um tem regra em `index.css` e o teste amarra os dois lados.

## Pendências conhecidas
- Telas ainda no layout antigo de cartões: a revisão da importação (tabelas),
  Perfil, Contas e o chat. Raio-X, Gastos, Editar gasto e Ajustes já estão no
  padrão (PR 3).
- `Switch` 52×32 e ícones 192/512 / splash a reavaliar.
- O manifest do PWA aceita uma cor só (`#F2F2F7`): no escuro há um flash claro
  na abertura do app instalado.
- Botão "gasto" do `TransferReviewDialog` usa `text-white` sobre `bg-success`;
  falta um `--success-foreground`.
