/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        moto: {
          50: '#fff1f2', 100: '#ffe0e2', 200: '#ffc6ca', 300: '#ff9aa2', 400: '#ff5e6b',
          500: '#f8283b', 600: '#e5091f', 700: '#c10418', 800: '#9f0819', 900: '#840d1b',
        },
        ink: { 950: '#07070a', 900: '#0d0d12', 850: '#121219', 800: '#181820', 700: '#23232e', 600: '#33333f', 400: '#8a8a99', 300: '#b4b4c2' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: { glow: '0 0 0 1px rgba(248,40,59,.35), 0 12px 40px -8px rgba(229,9,31,.45)' },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        fadeUp: { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
      },
      animation: { shimmer: 'shimmer 1.4s infinite', fadeUp: 'fadeUp .35s ease-out both' },
    },
  },
  plugins: [],
};
