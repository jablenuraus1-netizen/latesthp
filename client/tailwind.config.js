/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#232A3F',
          teal: '#7FD1C3',
          'teal-hover': '#6AC4B5',
        },
        canvas: {
          light: '#F6F3EC',
          dark: '#141824',
        },
        surface: {
          light: '#FFFFFF',
          dark: '#1D2334',
        },
        kpi: {
          butter: '#FBEBB5',
          sky: '#CFE5F8',
          aqua: '#CDEFE8',
          lime: '#E3F1BC',
        },
      },
      borderRadius: {
        card: '20px',
      },
      fontFamily: {
        sans: [
          'Plus Jakarta Sans',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
