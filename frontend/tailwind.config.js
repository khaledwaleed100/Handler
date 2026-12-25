/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  // Classes built at runtime ('pos-' + position) must be kept explicitly.
  safelist: [
    'pos-GK', 'pos-DEF', 'pos-MID', 'pos-FWD'
  ],
  darkMode: 'class',
  theme: { extend: {} },
  plugins: []
};
