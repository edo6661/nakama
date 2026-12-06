import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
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
