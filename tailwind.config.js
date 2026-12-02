/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        graphite: { 950: '#0b0d0f', 900: '#111418', 850: '#161a1f', 800: '#1b2026', 700: '#262c34', 600: '#343c46', 500: '#4a5461', 400: '#6b7684', 300: '#97a1ad', 200: '#c3cad3', 100: '#e4e8ec' },
        phosphor: '#4ade80', amber: { 400: '#fbbf24', 500: '#f59e0b' }, cyanx: '#22d3ee', alarm: '#ef4444',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
        sans: ['"IBM Plex Sans"', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
