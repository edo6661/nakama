import fs from 'node:fs'

const en = JSON.parse(fs.readFileSync('src/i18n/locales/en/payroll.json', 'utf8'))
const keys = []
;(function walk(o, p) {
  for (const k in o) {
    const f = p ? `${p}.${k}` : k
    if (typeof o[k] === 'object') walk(o[k], f)
    else keys.push(f.replace(/_(one|other)$/, ''))
  }
})(en, '')

const files = []
;(function dir(p) {
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const f = `${p}/${e.name}`
    if (e.isDirectory()) dir(f)
    else if (/\.tsx?$/.test(e.name)) files.push(f)
  }
})('src')
const src = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n')

const unused = [...new Set(keys)].filter((k) => {
  if (src.includes(`'${k}'`) || src.includes(`:${k}\``) || src.includes(`'payroll:${k}'`)) return false
  // dynamic template prefixes
  const parts = k.split('.')
  for (let i = 1; i < parts.length; i++) {
    const prefix = parts.slice(0, i).join('.')
    if (src.includes(`${prefix}.\${`)) return false
  }
  return true
})
console.log(unused.join('\n') || 'none unused')
