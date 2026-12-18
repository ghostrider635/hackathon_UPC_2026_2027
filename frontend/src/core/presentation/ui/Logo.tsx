import { useId } from 'react';
import { cn } from '../cn';

/** Les trois lames jaunes qui forment le « w » du logo RawSecure (repère : hauteur d'x = 100). */
const BLADES = [
  'M0,-44 Q106,6 88,122 Q51,35 0,-44Z',
  'M84,-18 Q162,17 150,102 Q122,39 84,-18Z',
  'M158,-4 Q205,11 186,56 Q176,24 158,-4Z',
] as const;

function Blades({ fill }: { fill: string }) {
  return (
    <g fill={fill}>
      {BLADES.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  );
}

/** Pictogramme seul (lames jaunes sur carré noir) : favicon, barre compacte. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8 shrink-0', className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#141414" stroke="#2A2A2A" />
      <g transform="translate(3.7 10.9) scale(0.13)">
        <Blades fill="#FFD400" />
      </g>
    </svg>
  );
}

/**
 * Logo officiel « rawsecure » : texte blanc, « w » formé de trois lames jaunes.
 * La taille suit la taille de police (className="text-4xl" pour l'agrandir).
 */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  const gradientId = useId();
  if (compact) {
    return (
      <span role="img" aria-label="RawSecure" className={cn('inline-flex', className)}>
        <LogoMark />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label="RawSecure"
      className={cn(
        'inline-flex select-none items-baseline font-logo text-[1.65rem] font-bold leading-none tracking-[0.015em] text-white',
        className,
      )}
    >
      <span aria-hidden>ra</span>
      <svg
        viewBox="-4 -50 218 176"
        aria-hidden
        className="h-[0.88em] w-[1.09em] shrink-0 translate-y-[0.13em] overflow-visible"
        style={{ margin: '0 0.02em 0 -0.05em' }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFD400" />
            <stop offset="1" stopColor="#E6BF00" />
          </linearGradient>
        </defs>
        <Blades fill={`url(#${gradientId})`} />
      </svg>
      <span aria-hidden>secure</span>
    </span>
  );
}
