/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#0b090c',
          900: '#120e15',
          800: '#1c161f',
          700: '#2a2130',
          600: '#3c3044',
        },
        ember: {
          400: '#ff8b3d',
          500: '#f56e28',
          600: '#e85d26',
          700: '#b83c14',
        },
        crimson: {
          500: '#c72c36',
          600: '#9e1b24',
          700: '#741219',
          900: '#3e090d',
        },
        gold: {
          300: '#f8e3a8',
          400: '#f3d284',
          500: '#d4a853',
          600: '#a87f32',
          700: '#78571e',
        },
        parchment: {
          100: '#f5eedc',
          200: '#e8dcc4',
          300: '#d1be9a',
          400: '#b1986e',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', '"Palatino Linotype"', 'Georgia', 'serif'],
        body: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        gold: '0 0 18px rgba(212, 168, 83, 0.25)',
        ember: '0 0 22px rgba(232, 93, 38, 0.35)',
        obsidian: '0 10px 30px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
};
