/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F8F8F4',
        surface: '#FFFFFF',
        brand: {
          DEFAULT: '#176B4D',
          dark: '#11513A',
          light: '#1F825E',
          mint: '#DDF3E8',
          lime: '#C6F36B',
        },
        ink: {
          DEFAULT: '#202522',
          secondary: '#747B75',
          muted: '#9CA39D',
        },
        line: '#E8EBE7',
      },
      fontFamily: {
        display: ['Manrope', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
        mono: ['Space Grotesk', 'monospace'],
      },
      boxShadow: {
        subtle: '0 1px 3px rgba(32, 37, 34, 0.04), 0 4px 14px rgba(32, 37, 34, 0.03)',
        card: '0 2px 8px rgba(32, 37, 34, 0.04), 0 12px 32px rgba(32, 37, 34, 0.05)',
        elevated: '0 10px 40px rgba(23, 107, 77, 0.08), 0 2px 10px rgba(32, 37, 34, 0.04)',
      },
      borderRadius: {
        xl: '14px',
        '2xl': '18px',
        '3xl': '24px',
      },
    },
  },
  plugins: [],
};
