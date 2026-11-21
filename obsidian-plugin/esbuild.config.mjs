// Сборка плагина в один main.js, как этого ждёт Obsidian.
// Адрес Supabase и публичный ключ по умолчанию берутся из .env приложения (папкой выше или KOLA_ENV_FILE):
// тогда в настройках плагина их вводить не нужно. Ключ публичный — тот же, что уже лежит в сайте.
import esbuild from 'esbuild'
import fs from 'fs'
import path from 'path'

function readEnv(file) {
  try {
    const pairs = fs.readFileSync(file, 'utf8').split(/\r?\n/)
      .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
      .map(m => [m[1], m[2].replace(/^["']|["']$/g, '')])
    return Object.fromEntries(pairs)
  } catch { return {} }
}
const env = readEnv(process.env.KOLA_ENV_FILE ?? path.resolve('..', '.env'))
const url = env.VITE_SUPABASE_URL ?? ''
const key = env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_KEY ?? ''
console.log(url ? `Supabase по умолчанию: ${url}` : 'В .env нет адреса Supabase — его нужно будет ввести в настройках плагина')

await esbuild.build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  outfile: 'main.js',
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  define: { __KOLA_URL__: JSON.stringify(url), __KOLA_KEY__: JSON.stringify(key) },
  logLevel: 'warning',
  minify: false,
})
console.log('Готово: main.js')
