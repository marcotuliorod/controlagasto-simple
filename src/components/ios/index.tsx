/*
 * Componentes do design system iOS (redução de escopo, 12/2026).
 * Referência visual: https://claude.ai/artifact/6XoM9RHFPQSYLY9cQkJRDv
 * Regras de uso: docs/design-system.md.
 */
import * as React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Título grande da tela (34pt), com subtítulo e ação opcional à direita. */
export function LargeTitle({
  title,
  subtitle,
  action,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-3 px-5 pb-2 pt-4 md:pt-8", className)}>
      <div className="min-w-0">
        <h1 className="text-[34px] font-bold leading-[41px] tracking-[0.01em]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[15px] leading-5 text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Grupo de lista (inset grouped): rótulo em caixa alta, linhas, rodapé. */
export function ListSection({
  header,
  footer,
  children,
  className,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-6", className)}>
      {header && (
        <h2 className="mx-9 mb-[7px] text-[13px] font-normal uppercase leading-[18px] tracking-[0.02em] text-muted-foreground">
          {header}
        </h2>
      )}
      <div className="mx-4 flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-card [&>*+*]:border-t-[0.5px] [&>*+*]:border-border">
        {children}
      </div>
      {footer && <p className="mx-9 mt-[7px] text-[13px] leading-[18px] text-muted-foreground">{footer}</p>}
    </section>
  );
}

type ListRowProps = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  value?: React.ReactNode;
  leading?: React.ReactNode;
  /** Navega: mostra a seta e vira link. */
  to?: string;
  onClick?: () => void;
  tone?: "default" | "primary" | "destructive";
  className?: string;
};

/** Linha de lista: 44pt no mínimo, valor à direita, seta só quando navega. */
export function ListRow({ title, subtitle, value, leading, to, onClick, tone = "default", className }: ListRowProps) {
  const toneClass = tone === "primary" ? "text-primary" : tone === "destructive" ? "text-destructive" : "text-foreground";
  const body = (
    <>
      {leading}
      <span className={cn("flex min-w-0 flex-1 flex-col", toneClass)}>
        <span className="truncate">{title}</span>
        {subtitle && <span className="truncate text-[13px] leading-[18px] text-muted-foreground">{subtitle}</span>}
      </span>
      {value !== undefined && (
        <span className="whitespace-nowrap text-right tabular-nums text-muted-foreground">{value}</span>
      )}
      {to && <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted-foreground/60" aria-hidden="true" />}
    </>
  );
  const base = cn(
    "flex min-h-11 w-full items-center gap-3 px-4 py-[11px] text-left text-[17px] leading-[22px]",
    (to || onClick) && "transition-colors active:bg-muted",
    className,
  );
  if (to) return <Link to={to} className={base}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={base}>{body}</button>;
  return <div className={base}>{body}</div>;
}

/** Controle segmentado: alterna visões do mesmo conteúdo. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode }[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("grid gap-0.5 rounded-[10px] bg-muted p-0.5", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-8 rounded-lg px-2 text-[13px] transition-colors",
              selected ? "bg-card font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-[#636366]" : "font-medium",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Cartão de número: rótulo pequeno e valor em negrito. */
export function StatTile({
  label,
  value,
  tone = "default",
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: "default" | "positive" | "warning";
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5 rounded-[18px] bg-card p-3", className)}>
      <span className="text-[13px] leading-[18px] text-muted-foreground">{label}</span>
      <span
        className={cn(
          "whitespace-nowrap text-[17px] font-bold tabular-nums",
          tone === "positive" && "text-success",
          tone === "warning" && "text-destructive",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/** Ponto de cor da categoria; a cor nunca é o único indicador (o nome vem ao lado). */
export function CategoryDot({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, backgroundColor: color }}
    />
  );
}
