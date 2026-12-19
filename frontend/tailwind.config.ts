import type { Config } from 'tailwindcss';

/**
 * Design system RAWSECURE — noir et jaune, en thème sombre ou clair.
 * Chaque couleur pointe vers une variable CSS (canaux RVB) définie dans src/index.css :
 * le thème clair redéfinit les variables, les classes restent les mêmes.
 */
const v = (name: string) => `rgb(var(--rs-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: v('bg'), // fond
          900: v('card'), // cartes
          800: v('raised'), // surfaces élevées
          700: v('border'), // bordures
        },
        fg: v('text'), // texte principal
        muted: v('text-muted'), // texte secondaire
        gold: {
          DEFAULT: v('gold'), // fonds et bordures jaunes (identiques dans les deux thèmes)
          hover: v('gold-hover'),
          soft: v('gold-soft'),
        },
        accent: {
          DEFAULT: v('accent'), // texte jaune : jaune sur noir, or foncé sur blanc (contraste AA)
          soft: v('accent-soft'),
        },
        'on-gold': v('on-gold'), // texte posé sur un fond jaune
        success: v('success'),
        warning: v('warning'),
        danger: v('danger'),
        critical: v('critical'),
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        logo: ['Nunito', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      borderRadius: { card: '14px' },
      boxShadow: {
        glow: '0 0 0 3px rgb(var(--rs-gold) / 0.25)',
        card: 'var(--rs-shadow-card)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'none' },
        },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'pulse-dot': { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: {
        'fade-in': 'fade-in 200ms ease-out',
        shimmer: 'shimmer 1.4s infinite',
        'pulse-dot': 'pulse-dot 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
