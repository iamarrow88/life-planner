// Установка собранного плагина в хранилище Obsidian:
//   npm run install-to -- "C:/путь/к/хранилищу"
// Копирует main.js, manifest.json и styles.css в <хранилище>/.obsidian/plugins/kolaapp/.
// Настройки плагина (data.json — вход и состояние синхронизации) не трогает.
import fs from 'fs'
import path from 'path'

const vault = process.argv[2]
if (!vault) { console.error('Укажи папку хранилища: npm run install-to -- "C:/путь/к/хранилищу"'); process.exit(1) }
if (!fs.existsSync(path.join(vault, '.obsidian'))) { console.error(`В «${vault}» нет папки .obsidian — это точно хранилище Obsidian? Открой его в Obsidian хотя бы раз.`); process.exit(1) }
if (!fs.existsSync('main.js')) { console.error('Сначала собери плагин: npm run build'); process.exit(1) }
const dest = path.join(vault, '.obsidian', 'plugins', 'kolaapp')
fs.mkdirSync(dest, { recursive: true })
for (const f of ['main.js', 'manifest.json', 'styles.css']) fs.copyFileSync(f, path.join(dest, f))
console.log(`Готово: ${dest}\nВ Obsidian: Настройки → Сторонние плагины → включи «KolaApp» (если Obsidian был открыт — перезапусти его или выключи и включи плагин).`)
