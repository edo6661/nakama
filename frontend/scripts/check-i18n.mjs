import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'rolldown/parseAst'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(__dirname, '../src')
const localesRoot = path.resolve(__dirname, '../src/i18n/locales')
const BASE_LOCALE = 'en'
const TARGET_LOCALE = 'id'

const PLURAL_SUFFIX_RE = /^(.*?)(?:_ordinal)?_(zero|one|two|few|many|other)$/
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_.-]+)(?:\s*,[^}]*)?\s*\}\}/g

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function listJsonFiles(localeDir) {
  if (!fs.existsSync(localeDir)) {
    return []
  }
  return fs
    .readdirSync(localeDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort()
}

function flattenLocaleObject(obj, prefix = '', out = new Map(), issues = []) {
  const keys = Object.keys(obj)
  if (keys.length === 0) {
    issues.push(prefix ? `Empty object at "${prefix}"` : 'Namespace file cannot be an empty "{}" object')
    return out
  }

  for (const key of keys) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    const value = obj[key]
    if (isPlainObject(value)) {
      flattenLocaleObject(value, fullKey, out, issues)
    } else if (typeof value === 'string') {
      out.set(fullKey, value)
    } else {
      issues.push(`Non-string leaf value at "${fullKey}" (found ${Array.isArray(value) ? 'array' : typeof value})`)
    }
  }
  return out
}

function extractPlaceholders(text) {
  const vars = new Set()
  for (const match of text.matchAll(PLACEHOLDER_RE)) {
    if (match[1]) {
      vars.add(match[1])
    }
  }
  return [...vars].sort()
}

function collectPluralGroups(keys) {
  const groups = new Map()
  for (const key of keys) {
    const match = key.match(PLURAL_SUFFIX_RE)
    if (!match) {
      continue
    }
    const baseKey = match[1]
    const suffix = key.slice(baseKey.length + 1)
    if (!groups.has(baseKey)) {
      groups.set(baseKey, new Set())
    }
    groups.get(baseKey).add(suffix)
  }
  return groups
}

function listSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (full !== localesRoot) {
        listSourceFiles(full, out)
      }
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// every string/template literal in src; keys are referenced as literals (t('a.b'), key maps, i18nKey="…")
// or as templates (t(`status.${value}`)), so a key no literal can produce is dead
function collectKeyReferences() {
  const literals = new Set()
  const prefixes = new Set()
  const templates = []

  const visit = (node) => {
    if (!node || typeof node.type !== 'string') {
      return
    }
    if (node.type === 'Literal' && typeof node.value === 'string') {
      literals.add(node.value)
      // 'status.' + value style concatenation
      if (/^[\w:.-]+\.$/.test(node.value)) {
        prefixes.add(node.value)
      }
    } else if (node.type === 'TemplateLiteral') {
      const parts = node.quasis.map((q) => q.value.cooked ?? q.value.raw)
      if (parts.length === 1) {
        literals.add(parts[0])
      } else if (/[a-zA-Z]{2,}/.test(parts.join(''))) {
        templates.push(new RegExp(`^${parts.map(escapeRegExp).join('[\\w.:-]+')}$`))
      }
    }
    for (const key of Object.keys(node)) {
      const child = node[key]
      if (Array.isArray(child)) {
        for (const item of child) {
          visit(item)
        }
      } else if (child && typeof child === 'object') {
        visit(child)
      }
    }
  }

  for (const file of listSourceFiles(srcRoot)) {
    const source = fs.readFileSync(file, 'utf8')
    try {
      visit(parseAst(source, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' }))
    } catch {
      // parse errors surface in i18n:lint and typecheck; skip here
    }
  }
  return { literals, prefixes, templates }
}

function isKeyReferenced(ns, key, refs) {
  const pluralMatch = key.match(PLURAL_SUFFIX_RE)
  const bases = pluralMatch ? [key, pluralMatch[1]] : [key]
  const candidates = bases.flatMap((base) => [base, `${ns}:${base}`])
  return candidates.some(
    (candidate) =>
      refs.literals.has(candidate) ||
      refs.templates.some((re) => re.test(candidate)) ||
      [...refs.prefixes].some((prefix) => prefix.length > 3 && candidate.startsWith(prefix)),
  )
}

function main() {
  const baseDir = path.join(localesRoot, BASE_LOCALE)
  const targetDir = path.join(localesRoot, TARGET_LOCALE)

  if (!fs.existsSync(baseDir) || !fs.existsSync(targetDir)) {
    console.error(`[i18n:check] Expected locale directories "${baseDir}" and "${targetDir}".`)
    process.exit(1)
  }

  const baseFiles = listJsonFiles(baseDir)
  const targetFiles = listJsonFiles(targetDir)
  const baseFileSet = new Set(baseFiles)
  const targetFileSet = new Set(targetFiles)

  const errors = []
  const unusedKeys = []
  const refs = collectKeyReferences()
  let checkedNamespaces = 0
  let checkedKeys = 0

  for (const file of baseFiles) {
    if (!targetFileSet.has(file)) {
      errors.push(`[${file}] Missing target locale file in "${TARGET_LOCALE}/"`)
    }
  }

  for (const file of targetFiles) {
    if (!baseFileSet.has(file)) {
      errors.push(`[${file}] Extra target locale file in "${TARGET_LOCALE}/" not present in "${BASE_LOCALE}/"`)
    }
  }

  if (baseFiles.length === 0) {
    errors.push(`No locale JSON files found under "${baseDir}"`)
  }

  for (const file of baseFiles) {
    if (!targetFileSet.has(file)) {
      continue
    }

    const ns = file.replace(/\.json$/, '')
    const basePath = path.join(baseDir, file)
    const targetPath = path.join(targetDir, file)

    let baseJson
    let targetJson
    try {
      baseJson = JSON.parse(fs.readFileSync(basePath, 'utf8'))
    } catch (err) {
      errors.push(`[${ns}] Failed to parse "${BASE_LOCALE}/${file}": ${err.message}`)
      continue
    }
    try {
      targetJson = JSON.parse(fs.readFileSync(targetPath, 'utf8'))
    } catch (err) {
      errors.push(`[${ns}] Failed to parse "${TARGET_LOCALE}/${file}": ${err.message}`)
      continue
    }

    if (!isPlainObject(baseJson)) {
      errors.push(`[${ns}] "${BASE_LOCALE}/${file}" must export a JSON object`)
      continue
    }
    if (!isPlainObject(targetJson)) {
      errors.push(`[${ns}] "${TARGET_LOCALE}/${file}" must export a JSON object`)
      continue
    }

    const structIssuesBase = []
    const structIssuesTarget = []
    const baseMap = flattenLocaleObject(baseJson, '', new Map(), structIssuesBase)
    const targetMap = flattenLocaleObject(targetJson, '', new Map(), structIssuesTarget)

    for (const issue of structIssuesBase) {
      errors.push(`[${ns}] (${BASE_LOCALE}) ${issue}`)
    }
    for (const issue of structIssuesTarget) {
      errors.push(`[${ns}] (${TARGET_LOCALE}) ${issue}`)
    }

    checkedNamespaces += 1
    checkedKeys += baseMap.size

    for (const key of baseMap.keys()) {
      if (!isKeyReferenced(ns, key, refs)) {
        unusedKeys.push(`${ns}:${key}`)
      }
    }

    // missing / extra keys
    for (const key of baseMap.keys()) {
      if (!targetMap.has(key)) {
        errors.push(`[${ns}] Missing key in "${TARGET_LOCALE}": ${key}`)
      }
    }
    for (const key of targetMap.keys()) {
      if (!baseMap.has(key)) {
        errors.push(`[${ns}] Extra key in "${TARGET_LOCALE}" (not in "${BASE_LOCALE}"): ${key}`)
      }
    }

    // empty string checks
    for (const [key, val] of baseMap.entries()) {
      if (val.trim().length === 0) {
        errors.push(`[${ns}] Empty value in "${BASE_LOCALE}": ${key}`)
      }
    }
    for (const [key, val] of targetMap.entries()) {
      if (val.trim().length === 0) {
        errors.push(`[${ns}] Empty value in "${TARGET_LOCALE}": ${key}`)
      }
    }

    // placeholder parity checks
    for (const [key, baseVal] of baseMap.entries()) {
      const targetVal = targetMap.get(key)
      if (targetVal === undefined) {
        continue
      }
      const baseVars = extractPlaceholders(baseVal)
      const targetVars = extractPlaceholders(targetVal)
      if (baseVars.join(',') !== targetVars.join(',')) {
        errors.push(
          `[${ns}] Placeholder mismatch at "${key}": ${BASE_LOCALE}=[${baseVars.join(', ')}] vs ${TARGET_LOCALE}=[${targetVars.join(', ')}]`,
        )
      }
    }

    // plural-suffix consistency checks
    const basePlurals = collectPluralGroups(baseMap.keys())
    const targetPlurals = collectPluralGroups(targetMap.keys())
    const allPluralBases = new Set([...basePlurals.keys(), ...targetPlurals.keys()])

    for (const baseKey of [...allPluralBases].sort()) {
      const baseSuffixes = basePlurals.get(baseKey)
      const targetSuffixes = targetPlurals.get(baseKey)

      if (baseSuffixes && !baseSuffixes.has('other') && !baseSuffixes.has('ordinal_other')) {
        errors.push(
          `[${ns}] Incomplete plural group in "${BASE_LOCALE}" at "${baseKey}": missing "_other" suffix`,
        )
      }
      if (targetSuffixes && !targetSuffixes.has('other') && !targetSuffixes.has('ordinal_other')) {
        errors.push(
          `[${ns}] Incomplete plural group in "${TARGET_LOCALE}" at "${baseKey}": missing "_other" suffix`,
        )
      }

      const baseList = baseSuffixes ? [...baseSuffixes].sort().join(',') : '(none)'
      const targetList = targetSuffixes ? [...targetSuffixes].sort().join(',') : '(none)'
      if (baseList !== targetList) {
        errors.push(
          `[${ns}] Plural suffix mismatch at "${baseKey}": ${BASE_LOCALE}=[${baseList}] vs ${TARGET_LOCALE}=[${targetList}]`,
        )
      }
    }
  }

  // warning only: a dynamic key built outside string/template literals would be a false positive
  if (unusedKeys.length > 0) {
    console.warn(`\n[i18n:check] ${unusedKeys.length} key(s) not referenced in src (remove if dead):\n`)
    for (const key of unusedKeys) {
      console.warn(`  - ${key}`)
    }
    console.warn('')
  }

  if (errors.length > 0) {
    console.error(`\n[i18n:check] Failed with ${errors.length} issue(s):\n`)
    for (const err of errors) {
      console.error(`  - ${err}`)
    }
    console.error('')
    process.exit(1)
  }

  console.log(
    `[i18n:check] Passed: ${checkedNamespaces} namespace(s), ${checkedKeys} key(s) verified across "${BASE_LOCALE}" and "${TARGET_LOCALE}".`,
  )
}

main()
