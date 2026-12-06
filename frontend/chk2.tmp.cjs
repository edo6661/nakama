const fs = require('fs')
const path = require('path')
function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)],
  )
}
const files = walk('../backend/internal').concat(walk('../backend/cmd')).filter((f) => f.endsWith('.go'))
const actions = new Set()
const entities = new Set()
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8')
  for (const m of s.matchAll(/recordAudit\(ctx,\s*"([A-Z_]+)",\s*"([a-z_]+)"/g)) {
    actions.add(m[1])
    entities.add(m[2])
  }
  for (const m of s.matchAll(/RecordWithCompany\([^"]*"([A-Z_]+)",\s*"([a-z_]+)"/g)) {
    actions.add(m[1])
    entities.add(m[2])
  }
  for (const m of s.matchAll(/Action:\s*"([A-Z_]+)",\s*Entity:\s*"([a-z_]+)"/g)) {
    actions.add(m[1])
    entities.add(m[2])
  }
}
for (const lng of ['en', 'id']) {
  const j = require(`./src/i18n/locales/${lng}/audit.json`)
  console.log(lng, 'backend actions', actions.size, 'missing', [...actions].filter((c) => !j.action[c]))
  console.log(lng, 'backend entities', entities.size, 'missing', [...entities].filter((c) => !j.entity[c]))
}
// identical en/id values in new namespaces
function flat(o, p = '') {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, p + k + '.') : [[p + k, v]]))
}
for (const ns of ['audit', 'superadmin']) {
  const en = Object.fromEntries(flat(require(`./src/i18n/locales/en/${ns}.json`)))
  const id = Object.fromEntries(flat(require(`./src/i18n/locales/id/${ns}.json`)))
  console.log(ns, 'identical:', Object.keys(en).filter((k) => en[k] === id[k]))
}
