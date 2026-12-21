/** @type {import('tailwindcss').Config} */
export default {
  // на телефоне «наведение» не должно залипать на нажатой кнопке
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Onest', 'system-ui', 'sans-serif'] },
      backgroundImage: {
        brand: 'linear-gradient(135deg, #7C5CE6 0%, #E4569E 100%)',
        'brand-soft': 'linear-gradient(135deg, #F1EBFE 0%, #FDEBF4 100%)',
      },
      colors: {
        bg: '#F6F5FA', card: '#FFFFFF', ink: '#1F1B2E', mute: '#6B677D', line: '#E9E6F1',
        // акцент: фиолетовый → розовый. Для текста и рамок — фиолетовый (accent), для заливок — градиент bg-brand
        accent: { DEFAULT: '#6D4AD6', soft: '#F2EDFD', deep: '#3B2A86', pink: '#E4569E' },
        // зелёный — только для сделанного: выполненные задачи, отметки и потраченное время
        success: { DEFAULT: '#1D7052', soft: '#E1F3EB' },
      },
    },
  },
}
