/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        messenger: {
          blue: '#0084ff',
          background: '#f0f2f5',
          text: '#050505',
        },
      },
    },
  },
  plugins: [],
}
