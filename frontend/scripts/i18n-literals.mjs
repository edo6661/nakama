// i18n:lint — flags hardcoded user-visible strings in src/**/*.{ts,tsx}.
// ast-based (oxc parser bundled with vite/rolldown) so multi-line jsx text and ternaries are covered without regex hacks.
// escape hatch: `i18n-ignore` on the same line or `i18n-ignore-next-line` on the line above; `i18n-ignore-file` anywhere in the file.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'rolldown/parseAst'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(__dirname, '../src')

const EXCLUDED_DIRS = new Set([path.join(srcRoot, 'i18n', 'locales')])
const EXCLUDED_FILE_RE = /\.(test|spec)\.tsx?$|\.d\.ts$/

// regulatory terms and brand stay literal in both languages (prepare/i18n/00_INDEX.md)
const WHITELIST_TERMS = [
  'PPh 21 TER',
  'PPh 21',
  'BPJS Kesehatan',
  'BPJS Ketenagakerjaan',
  'BPJS JKK',
  'BPJS JKM',
  'BPJS JHT',
  'BPJS JP',
  'BPJS',
  'PP 58/2023',
  'PTKP',
  'NIK',
  'NPWP',
  'WIB',
  'KPI',
  'IDR',
  'Nakama HRIS',
  'Nakama',
  'Asia/Jakarta',
]
const WHITELIST_RE = new RegExp(
  WHITELIST_TERMS.sort((a, b) => b.length - a.length)
    .map((term) => `\\b${term.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\b`)
    .join('|'),
  'g',
)

const UI_JSX_ATTRS = new Set([
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt',
  'label',
  'description',
  'tooltip',
  'confirmLabel',
  'cancelLabel',
  'submitLabel',
  'emptyText',
  'emptyMessage',
  'helperText',
  'hint',
  'heading',
  'subtitle',
  'caption',
  'message',
])
// recharts series names render in legends/tooltips
const CHART_SERIES_ELEMENTS = new Set(['Bar', 'Line', 'Area', 'Pie', 'Radar', 'Scatter', 'Funnel'])
const UI_OBJECT_PROPS = new Set([
  'label',
  'title',
  'description',
  'placeholder',
  'message',
  'tooltip',
  'heading',
  'subtitle',
  'hint',
  'helperText',
  'emptyText',
  'emptyMessage',
  'caption',
  'ariaLabel',
  'confirmLabel',
  'cancelLabel',
])
const ZOD_MESSAGE_METHODS = new Set([
  'min',
  'max',
  'length',
  'email',
  'url',
  'uuid',
  'regex',
  'nonempty',
  'refine',
  'superRefine',
  'int',
  'positive',
  'nonnegative',
  'negative',
  'gte',
  'lte',
  'gt',
  'lt',
  'datetime',
  'multipleOf',
])
const DIALOG_FUNCS = new Set(['confirm', 'alert', 'prompt'])

// format samples (emails, urls, html entities, PTKP status codes) read the same in every language
const NEUTRAL_TOKEN_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/\S+|&[a-z]+;|&#\d+;|\b(?:TK|K|K\/I)\/[0-3]\b/gi
const UNIT_WORDS = new Set(['m', 'km', 'B', 'KB', 'MB', 'GB', 'px'])

function hasLetters(text) {
  const words = text.replace(NEUTRAL_TOKEN_RE, ' ').replace(WHITELIST_RE, ' ').match(/\p{L}+/gu)
  return Boolean(words?.some((word) => !UNIT_WORDS.has(word)))
}

// key-like values (`nav.dashboard`, `errors:network`, `LEAVE_DATE_OVERLAP`, `pending`) are not prose
function looksLikeKeyOrCode(text) {
  const value = text.trim()
  if (/\s/.test(value)) {
    return false
  }
  return (
    /^[a-z][\w-]*(?::[\w.-]+)?(?:\.[\w-]+)*$/.test(value) ||
    /^[A-Z][A-Z0-9_]*$/.test(value) ||
    /^[\w-]+:[\w.-]+$/.test(value)
  )
}

function isProse(text) {
  return hasLetters(text) && !looksLikeKeyOrCode(text)
}

function listSourceFiles(dir, out = []) {
  if (EXCLUDED_DIRS.has(dir)) {
    return out
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      listSourceFiles(full, out)
    } else if (/\.tsx?$/.test(entry.name) && !EXCLUDED_FILE_RE.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function buildLineIndex(source) {
  const starts = [0]
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) {
      starts.push(i + 1)
    }
  }
  return starts
}

function lineOf(lineStarts, offset) {
  let lo = 0
  let hi = lineStarts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lineStarts[mid] <= offset) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo + 1
}

function jsxName(node) {
  if (!node) {
    return ''
  }
  if (node.type === 'JSXIdentifier') {
    return node.name
  }
  if (node.type === 'JSXMemberExpression') {
    return `${jsxName(node.object)}.${jsxName(node.property)}`
  }
  if (node.type === 'JSXNamespacedName') {
    return `${node.namespace.name}:${node.name.name}`
  }
  return ''
}

function propertyName(node) {
  if (!node) {
    return ''
  }
  if (node.type === 'Identifier') {
    return node.name
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  return ''
}

function calleeInfo(callee) {
  if (!callee) {
    return { object: '', property: '', isMember: false }
  }
  if (callee.type === 'Identifier') {
    return { object: '', property: callee.name, isMember: false }
  }
  if (callee.type === 'MemberExpression' && !callee.computed) {
    const object =
      callee.object.type === 'Identifier'
        ? callee.object.name
        : callee.object.type === 'MemberExpression' && !callee.object.computed
          ? propertyName(callee.object.property)
          : ''
    return { object, property: propertyName(callee.property), isMember: true }
  }
  return { object: '', property: '', isMember: false }
}

// string-ish values reachable from an expression without calling anything (ternaries, ||, ??, templates)
function collectStaticStrings(node, out = []) {
  if (!node) {
    return out
  }
  switch (node.type) {
    case 'Literal':
      if (typeof node.value === 'string') {
        out.push({ node, text: node.value })
      }
      break
    case 'TemplateLiteral':
      // `_` stands in for each ${…} so `auth:${role}` stays key-like and `Open ${name}` stays prose
      out.push({ node, text: node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('_') })
      break
    case 'ConditionalExpression':
      collectStaticStrings(node.consequent, out)
      collectStaticStrings(node.alternate, out)
      break
    case 'LogicalExpression':
      collectStaticStrings(node.left, out)
      collectStaticStrings(node.right, out)
      break
    case 'BinaryExpression':
      if (node.operator === '+') {
        collectStaticStrings(node.left, out)
        collectStaticStrings(node.right, out)
      }
      break
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      collectStaticStrings(node.expression, out)
      break
    case 'JSXExpressionContainer':
      collectStaticStrings(node.expression, out)
      break
    default:
      break
  }
  return out
}

function scanFile(file) {
  const source = fs.readFileSync(file, 'utf8')
  if (source.includes('i18n-ignore-file')) {
    return []
  }
  const lang = file.endsWith('.tsx') ? 'tsx' : 'ts'
  let ast
  try {
    ast = parseAst(source, { lang })
  } catch (err) {
    return [{ file, line: 1, rule: 'parse-error', severity: 'error', text: String(err.message ?? err) }]
  }

  const lineStarts = buildLineIndex(source)
  const lines = source.split('\n')
  const findings = []

  function report(node, rule, text, severity = 'error', leadingOffset = 0) {
    const line = lineOf(lineStarts, node.start + leadingOffset)
    const current = lines[line - 1] ?? ''
    const previous = lines[line - 2] ?? ''
    if (/i18n-ignore(?!-)/.test(current) || previous.includes('i18n-ignore-next-line')) {
      return
    }
    findings.push({ file, line, rule, severity, text: text.replace(/\s+/g, ' ').trim().slice(0, 90) })
  }

  function reportStrings(expr, rule, predicate, severity) {
    for (const { node, text } of collectStaticStrings(expr)) {
      if (predicate(text)) {
        report(node, rule, text, severity)
      }
    }
  }

  function visit(node, parent) {
    if (!node || typeof node.type !== 'string') {
      return
    }

    switch (node.type) {
      case 'JSXText':
        if (hasLetters(node.value)) {
          // jsx text starts right after the opening tag; point at the first visible character
          report(node, 'jsx-text', node.value, 'error', node.value.length - node.value.trimStart().length)
        }
        break
      case 'JSXExpressionContainer':
        if (parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment')) {
          reportStrings(node.expression, 'jsx-expression', hasLetters)
        }
        break
      case 'JSXAttribute': {
        const name = jsxName(node.name)
        const element = parent?.type === 'JSXOpeningElement' ? jsxName(parent.name) : ''
        const isUiAttr = UI_JSX_ATTRS.has(name) || (name === 'name' && CHART_SERIES_ELEMENTS.has(element))
        if (isUiAttr && node.value) {
          reportStrings(node.value, `jsx-attr:${name}`, hasLetters)
        }
        break
      }
      case 'Property': {
        const key = propertyName(node.key)
        if (!node.computed && UI_OBJECT_PROPS.has(key)) {
          reportStrings(node.value, `prop:${key}`, isProse)
        }
        break
      }
      case 'CallExpression': {
        const { object, property, isMember } = calleeInfo(node.callee)
        const [first, second] = node.arguments
        if (object === 'notify' || object === 'toast' || (object === '' && property === 'toast')) {
          reportStrings(first, `${object || property}()`, isProse)
        } else if (DIALOG_FUNCS.has(property) && (object === '' || object === 'window')) {
          reportStrings(first, `${property}()`, hasLetters)
        } else if (property === 't' && second) {
          reportStrings(second, 't-default-value', isProse)
        } else if (isMember && ZOD_MESSAGE_METHODS.has(property)) {
          for (const arg of node.arguments) {
            reportStrings(arg, `zod.${property}()`, isProse)
          }
        }
        break
      }
      case 'NewExpression':
        if (node.callee.type === 'Identifier' && /Error$/.test(node.callee.name)) {
          reportStrings(node.arguments[0], 'error-message', isProse, 'warn')
        }
        break
      case 'AssignmentExpression':
        if (
          node.left.type === 'MemberExpression' &&
          propertyName(node.left.property) === 'title' &&
          node.left.object.type === 'Identifier' &&
          node.left.object.name === 'document'
        ) {
          reportStrings(node.right, 'document.title', hasLetters)
        }
        break
      default:
        break
    }

    for (const key of Object.keys(node)) {
      if (key === 'parent') {
        continue
      }
      const child = node[key]
      if (Array.isArray(child)) {
        for (const item of child) {
          if (item && typeof item.type === 'string') {
            visit(item, node)
          }
        }
      } else if (child && typeof child.type === 'string') {
        visit(child, node)
      }
    }
  }

  visit(ast, null)
  return findings
}

function main() {
  const files = listSourceFiles(srcRoot)
  const findings = files.flatMap(scanFile)
  const errors = findings.filter((f) => f.severity === 'error')
  const warnings = findings.filter((f) => f.severity === 'warn')
  const verbose = process.argv.includes('--warnings')

  const print = (list, label) => {
    for (const f of list) {
      const rel = path.relative(path.resolve(srcRoot, '..'), f.file).replace(/\\/g, '/')
      console.error(`  ${label} ${rel}:${f.line}  [${f.rule}]  "${f.text}"`)
    }
  }

  if (verbose && warnings.length > 0) {
    console.error(`\n[i18n:lint] ${warnings.length} warning(s) (Error messages; translate if they reach the UI):\n`)
    print(warnings, 'warn ')
  }

  if (errors.length > 0) {
    console.error(`\n[i18n:lint] Found ${errors.length} hardcoded UI string(s):\n`)
    print(errors, 'error')
    console.error(
      '\n  Move the text to src/i18n/locales/{en,id}/<ns>.json and use t(). Regulatory terms/brand are whitelisted in scripts/i18n-literals.mjs.\n',
    )
    process.exit(1)
  }

  const warnNote = warnings.length > 0 && !verbose ? ` (${warnings.length} Error-message warning(s); run with --warnings)` : ''
  console.log(`[i18n:lint] Passed: ${files.length} file(s) scanned, no hardcoded UI strings${warnNote}.`)
}

main()
