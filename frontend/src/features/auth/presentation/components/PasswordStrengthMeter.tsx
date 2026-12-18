import { cn } from '@/core/presentation';
import { passwordStrength } from '../../domain/rules/password-strength';

const barColors = ['bg-danger', 'bg-danger', 'bg-warning', 'bg-gold', 'bg-success'];

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const s = passwordStrength(password);
  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 flex-1 rounded-full transition-colors duration-200',
              i < s.score ? barColors[s.score] : 'bg-ink-700',
            )}
          />
        ))}
      </div>
      <p className="text-xs text-muted">
        Robustesse : <span className="font-medium text-white">{s.label}</span>
      </p>
    </div>
  );
}
