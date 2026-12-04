# Design system — visual "vidro" (A2-P)

Padrão único do app desde a PR 8c (04/12/2026). Antes disso o visual ficava atrás
da chave `data-visual="vidro"`; a chave, o script em `index.html`, a saída
`?visual=off` e os blocos-ponte de CSS foram removidos.

## Base
- **Fundo:** branco puro no claro, preto puro no escuro, sempre chapado. Não use
  `bg-gradient-to-*` em página ou cabeçalho (`src/lib/visualHooks.test.ts` falha).
- **Fonte:** DM Sans Variable, self-host via `@fontsource-variable/dm-sans`
  (`src/main.tsx`). Sem Google Fonts.
- **Tokens:** todos em `src/index.css`, `:root` (claro) e `.dark` (escuro), como
  triplas HSL. Tailwind lê via `hsl(var(--x))` em `tailwind.config.ts`.

## Cores
| Uso | Classe |
| --- | --- |
| Texto principal / secundário | `text-foreground` / `text-muted-foreground` |
| Ação, link | `text-primary`, `bg-primary` + `text-primary-foreground` |
| Positivo (receita, sucesso) | `text-success`, `bg-success/10`, `border-success/30` |
| Negativo (gasto, erro) | `text-destructive`, `bg-destructive/10`, `border-destructive/30` |
| Atenção | `text-warning`, `bg-warning/10`, `border-warning/30` |
| Informação | `text-info`, `bg-info/10`, `border-info/30` |
| Série extra (ex.: "épico", investimento) | `text-chart-4`, `bg-chart-4/10` |
| Gráficos | `hsl(var(--chart-1…6))` |

Fundo de alerta no escuro: `dark:bg-<token>/[0.14]` (um pouco mais denso que
`/10`, que some no preto puro).

**Não use classe de paleta crua** (`text-green-500`, `bg-red-50`, `text-gray-600`…):
ela ignora o tema e não tem contraste verificado. O teste
`visualHooks.test.ts` barra qualquer uma em `src/` (exceto `ui/toast.tsx`, do
shadcn).

## Vidro
Classes utilitárias em `src/index.css`:
- `.glass` — cards de destaque (hero, insight). `<Card variant="glass">`.
- `.glass-strong` — navegação, sheets, diálogos, popovers (sobre conteúdo).
- `.glass-soft` — insights e avisos.
- `.chat-bubble-assistant` — tinta do vidro **sem** blur.

Regras:
- Dado financeiro (listas, tabelas, valores) sempre em superfície sólida
  (`bg-card`, o `<Card>` padrão).
- No máximo ~3 vidros simultâneos por tela.
- Nunca blur em item de lista virtualizada nem em bolhas do chat.
- Fallback opaco automático sem `backdrop-filter`, com
  `prefers-reduced-transparency` ou `prefers-contrast: more`.
- Os seletores levam `:root` na frente (especificidade 0,2,0) para vencer as
  utilitárias `bg-*`/`border-*` que o componente já traz.

## Contraste
`src/lib/glassContrast.test.ts` lê `:root`/`.dark`, compõe o vidro sobre
background/card/muted e exige ≥ 4,5:1 para texto, primária, status e botões. Ao
mudar um token, rode `npx vitest run src/lib/glassContrast.test.ts`.

## Ganchos de layout
`app-main`, `app-bottom-nav` (barra inferior flutuante no mobile), `chat-page`,
`command-root`, `card-surface` (raio `--radius-card` sem trocar o `rounded-md`
que os E2E usam como seletor). Cada um tem regra em `index.css` e o teste amarra
os dois lados.

## Pendências conhecidas
- `Switch` 52×32 e ícones 192/512 / splash a reavaliar.
- O manifest do PWA aceita uma cor só: `background_color` branco dá um flash
  branco na abertura do app instalado com o sistema escuro.
- Botão "gasto" do `TransferReviewDialog` usa `text-white` sobre `bg-success`;
  no escuro o verde é claro e o contraste fica baixo (falta um
  `--success-foreground`).
