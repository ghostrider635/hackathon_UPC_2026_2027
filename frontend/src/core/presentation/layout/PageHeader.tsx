import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'gold' | 'danger' | 'success' | 'warning';
}) {
  const valueCls = {
    default: 'text-fg',
    gold: 'text-accent',
    danger: 'text-danger',
    success: 'text-success',
    warning: 'text-warning',
  }[tone];
  return (
    <div className="rounded-card border border-ink-700 bg-ink-900 p-4 transition-colors duration-200 hover:border-ink-700/80 hover:bg-ink-800/60">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        {icon && <span className="text-accent">{icon}</span>}
      </div>
      <p className={`num mt-2 text-2xl font-semibold tracking-tight ${valueCls}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
