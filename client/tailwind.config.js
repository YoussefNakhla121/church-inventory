/** Colours follow the logo: royal blue, deep navy, a pale-sky page and a small gold accent. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0A3F9E', 50: '#EAF1FD', 100: '#D5E1F5', 600: '#0A3F9E', 700: '#083484', 800: '#0B2559', 900: '#081B42' },
        gold: { DEFAULT: '#F5B301', 50: '#FFF8E1', 100: '#FFF3CC', 700: '#6B4A00' },
        cream: '#F5F8FE', sand: '#EAF1FD', line: '#D5E1F5', ink: '#0F1B3D', muted: '#55627F', ok: '#1E7A4D', bad: '#B42318',
      },
      fontFamily: { sans: ['Cairo', 'Tahoma', 'sans-serif'] },
    },
  },
  plugins: [],
};
