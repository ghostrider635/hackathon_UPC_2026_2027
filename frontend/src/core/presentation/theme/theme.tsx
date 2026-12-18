import { Moon, Sun } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '../cn';

export type Theme = 'dark' | 'light';

/** Clé de stockage : aussi lue par le script anti-flash de index.html (garder les deux synchronisées). */
export const THEME_STORAGE_KEY = 'rawsecure.theme';

function readInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* stockage indisponible : on suit le système */
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches)
    return 'light';
  return 'dark';
}

function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'light' ? '#F5F5F5' : '#0A0A0A');
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: readInitialTheme(),
  setTheme: (theme) => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* le choix ne sera simplement pas mémorisé */
    }
    set({ theme });
  },
  toggle: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
}));

// Synchronise le DOM au chargement du module (le script de index.html l'a normalement déjà fait).
applyTheme(useThemeStore.getState().theme);

export const useTheme = (): Theme => useThemeStore((s) => s.theme);

/** Bouton soleil / lune : bascule entre le mode sombre et le mode clair. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  const toggle = useThemeStore((s) => s.toggle);
  const toLight = theme === 'dark';
  const label = toLight ? 'Passer en mode clair' : 'Passer en mode sombre';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-ink-700 bg-ink-900 text-muted transition-colors duration-150 hover:border-gold/60 hover:text-accent',
        className,
      )}
    >
      {toLight ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}
