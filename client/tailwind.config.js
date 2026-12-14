/** Colours follow the old site: espresso header, warm cream page, terracotta accents. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#C0602E', 50: '#FBF2EA', 100: '#F0DCCB', 600: '#C0602E', 700: '#A24D22', 800: '#2B1810', 900: '#1E100A' },
        cream: '#F5F0EA', sand: '#F2ECE4', line: '#E6DCD0', ink: '#2B1A12', muted: '#7A6A5E', ok: '#3F8A55', bad: '#B42318',
      },
      fontFamily: { sans: ['Cairo', 'Tahoma', 'sans-serif'] },
    },
  },
  plugins: [],
};
