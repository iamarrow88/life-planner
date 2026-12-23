/** @type {import('tailwindcss').Config} */
const v = name => `rgb(var(--${name}) / <alpha-value>)`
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
        // цвета — переменные из style.css: у светлой и тёмной темы (по настройке телефона) свои значения
        bg: v('bg'), card: v('card'), ink: v('ink'), mute: v('mute'), line: v('line'),
        // акцент: фиолетовый → розовый. Для текста и рамок — фиолетовый (accent), для заливок — градиент bg-brand
        accent: { DEFAULT: v('accent'), soft: v('accent-soft'), deep: v('accent-deep'), pink: '#E4569E' },
        // зелёный — только для сделанного: выполненные задачи, отметки и потраченное время
        success: { DEFAULT: v('success'), soft: v('success-soft') },
      },
    },
  },
}
