/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Dark styles follow the in-app theme switch (the `dark` class on <html>), not the OS setting.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Cool near-black scale. The app is dark-first: 950 is the page,
        // 900 the cards, 800 raised surfaces and borders.
        ink: {
          50:  '#f6f7fb',
          100: '#e9ecf3',
          200: '#d3d8e4',
          300: '#aeb5c6',
          400: '#8a92a6',
          500: '#636b80',
          600: '#454c5e',
          700: '#2c3240',
          800: '#1b1f29',
          900: '#11141b',
          950: '#08090d',
        },
        paper: {
          DEFAULT: '#faf9f6',
          dark:    '#f1efe9',
        },
        marker: '#c6ff4a',
        // Electric lime: money, success, primary actions.
        brand: {
          50:  '#f7ffe6',
          100: '#ecffc4',
          200: '#dcff8f',
          300: '#cdff57',
          400: '#bdf52c',
          500: '#a3de10',
          600: '#7fb208',
          700: '#5f860b',
          800: '#4b6a0f',
          900: '#3f5a12',
          950: '#203204',
        },
        // Primary action colour for the bright theme.
        iris: {
          50:  '#f3f0ff',
          100: '#e8e2ff',
          200: '#d3c9ff',
          300: '#b3a2ff',
          400: '#9277ff',
          500: '#7552ff',
          600: '#5f37f5',
          700: '#4f28d9',
          800: '#4022ad',
          900: '#351f88',
        },
        sun:   { 300: '#ffc27a', 400: '#ffa94d', 500: '#ff8a1f', 600: '#ea6f00' },
        sky2:  { 300: '#8fd8ff', 400: '#4cc2ff', 500: '#13a8f5' },
        blush: { 300: '#ffb3cf', 400: '#ff86b2', 500: '#f45d97' },
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"Instrument Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        'soft': '0 1px 2px rgb(16 16 30 / 0.04), 0 8px 24px -12px rgb(16 16 30 / 0.12)',
        'lift': '0 2px 4px rgb(16 16 30 / 0.04), 0 18px 40px -18px rgb(16 16 30 / 0.25)',
        'block': '0 6px 0 0 rgb(16 16 30 / 0.9)',
        'glow': '0 0 0 1px rgb(95 55 245 / 0.2)',
        'glow-sm': '0 0 0 1px rgb(95 55 245 / 0.15)',
        'hard': '0 2px 4px rgb(16 16 30 / 0.04), 0 18px 40px -18px rgb(16 16 30 / 0.25)',
        'hard-sm': '0 1px 2px rgb(16 16 30 / 0.04), 0 8px 24px -12px rgb(16 16 30 / 0.12)',
      },
      borderRadius: { '4xl': '2rem' },
      keyframes: {
        'float-y': { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        'shine':   { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
        'pulse-ring': { '0%': { boxShadow: '0 0 0 0 rgb(189 245 44 / 0.45)' }, '100%': { boxShadow: '0 0 0 12px rgb(189 245 44 / 0)' } },
        'marquee': { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } },
      },
      animation: {
        'float-y': 'float-y 6s ease-in-out infinite',
        'shine': 'shine 3s linear infinite',
        'pulse-ring': 'pulse-ring 1.6s ease-out infinite',
        'marquee': 'marquee 40s linear infinite',
      },
    },
  },
  plugins: [],
};
