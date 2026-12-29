// tailwind.config.js
/** @type {import('tailwindcss').Config} */
// Colours come from CSS variables (theme/).
const { themedColors } = require('./theme/families')

module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans:    ['var(--font-body)'],
        display: ['var(--font-body)'],
      },

      // Bangla letters are harder to read small than Latin ones, so the
      // public site gets the smallest sizes one step larger (globals.css).
      fontSize: {
        '2xs': ['var(--text-2xs)', { lineHeight: '1.4' }],
        xs:    ['var(--text-xs)', { lineHeight: '1.5' }],
      },

      colors: {
        ...themedColors(),
        // Surfaces: page background, cards, menus/toasts/dialogs, quiet bands.
        page:   'rgb(var(--page-rgb) / <alpha-value>)',
        panel:  'rgb(var(--panel-rgb) / <alpha-value>)',
        raised: 'rgb(var(--raised-rgb) / <alpha-value>)',
        band:   'rgb(var(--band-rgb) / <alpha-value>)',
        line:   'rgb(var(--line-rgb) / <alpha-value>)',
      },

      // One tight set of corners.
      borderRadius: {
        md:    '5px',
        lg:    '6px',
        xl:    '8px',
        '2xl': '10px',
        '3xl': '12px',
      },

      boxShadow: {
        pop: '0 12px 32px -8px rgb(16 22 19 / 0.18), 0 2px 6px rgb(16 22 19 / 0.06)',
      },

      keyframes: {
        shimmer: {
          '0%':   { backgroundPosition: '-600px 0' },
          '100%': { backgroundPosition: '600px 0' },
        },
      },
      animation: {
        'shimmer':  'shimmer 1.6s infinite ease-in-out',
      },
    },
  },
  plugins: [],
}
