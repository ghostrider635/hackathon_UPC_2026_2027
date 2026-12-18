import { toMajor, type Money } from '@/core/domain';

const moneyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(m: Money, options: { signed?: boolean } = {}): string {
  let fmt = moneyFormatters.get(m.currency);
  if (!fmt) {
    fmt = new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: m.currency,
      minimumFractionDigits: 2,
    });
    moneyFormatters.set(m.currency, fmt);
  }
  const value = fmt.format(toMajor(m));
  return options.signed && m.minor > 0 ? `+${value}` : value;
}

const numberFmt = new Intl.NumberFormat('fr-FR');
export function formatNumber(n: number): string {
  return numberFmt.format(n);
}

const compactUsd = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
});
export function formatCompactUsd(minor: number): string {
  return compactUsd.format(minor / 100);
}

const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function formatDateTime(d: Date): string {
  return dateTimeFmt.format(d);
}
export function formatShortDate(d: Date): string {
  return dateFmt.format(d);
}
export function formatTime(d: Date): string {
  return timeFmt.format(d);
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function formatRelative(d: Date, now: Date = new Date()): string {
  const diff = Math.round((d.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(diff, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

export function maskAccountNumber(n: string): string {
  return n.length <= 4 ? n : `•••• ${n.slice(-4)}`;
}
