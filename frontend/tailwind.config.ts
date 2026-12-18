import type { Config } from 'tailwindcss';

/**
 * Design system RAWSECURE — noir et jaune.
 * Les mêmes valeurs sont exposées en variables CSS dans src/index.css.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0A0A0A', // fond
          900: '#141414', // cartes
          800: '#1F1F1F', // surfaces élevées
          700: '#2A2A2A', // bordures
        },
        gold: {
          DEFAULT: '#FFD400',
          hover: '#E6BF00',
          soft: '#FFF3A3',
        },
        muted: '#A3A3A3',
        success: '#22C55E',
        warning: '#F59E0B',
        danger: '#EF4444',
        critical: '#DC2626',
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        logo: ['Nunito', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      borderRadius: { card: '14px' },
      boxShadow: {
        glow: '0 0 0 3px rgba(255, 212, 0, 0.25)',
        card: '0 1px 0 rgba(255,255,255,0.03) inset, 0 10px 30px -12px rgba(0,0,0,0.6)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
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
