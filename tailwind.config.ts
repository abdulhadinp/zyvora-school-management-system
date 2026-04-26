import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}', './types/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#2563eb',
          600: '#1d4ed8',
          700: '#1e40af',
          800: '#1e3a8a',
          900: '#172554'
        }
      },
      boxShadow: {
        soft: '0 20px 45px rgba(15, 23, 42, 0.08)',
        card: '0 10px 30px rgba(37, 99, 235, 0.08)'
      },
      fontFamily: {
        sans: ['var(--font-plus-jakarta-sans)', 'sans-serif'],
        heading: ['var(--font-sora)', 'sans-serif']
      },
      backgroundImage: {
        'hero-radial': 'radial-gradient(circle at top, rgba(37,99,235,0.14), transparent 42%), radial-gradient(circle at bottom right, rgba(59,130,246,0.12), transparent 32%)'
      }
    }
  },
  plugins: []
};

export default config;