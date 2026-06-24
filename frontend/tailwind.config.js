/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#0D0F14', 50: '#f7f7f8', 100: '#eeeef1', 200: '#d4d5db', 800: '#1e2130', 900: '#0D0F14' },
        signal: { DEFAULT: '#2563EB', 50: '#eff6ff', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563EB', 700: '#1d4ed8' },
        amber: { DEFAULT: '#F59E0B', 50: '#fffbeb', 400: '#fbbf24', 500: '#F59E0B' },
        rose: { DEFAULT: '#E11D48', 50: '#fff1f2', 500: '#E11D48' },
        jade: { DEFAULT: '#10B981', 50: '#ecfdf5', 500: '#10B981' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4,0,0.6,1) infinite',
        'fade-up': 'fadeUp 0.3s ease-out',
        'slide-in': 'slideIn 0.2s ease-out',
      },
      keyframes: {
        fadeUp: { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        slideIn: { '0%': { opacity: 0, transform: 'translateX(-8px)' }, '100%': { opacity: 1, transform: 'translateX(0)' } },
      },
    },
  },
  plugins: [],
};
