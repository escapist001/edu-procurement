import { lawLabel } from './format.ts'
import type { Row } from './types.ts'

export type Order = 'recent' | 'price' | 'drop'

// Ключом служит строка из ЕИС. У 44-ФЗ встречаются номера с ведущим нулём.
export function selection(raw: string | null, rows: Row[]): Set<string> {
  if (!raw) return new Set()
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new TypeError('Неверный формат подборки')
  const known = new Set(rows.map(r => r.n))
  return new Set(parsed.filter(id => typeof id === 'string' && known.has(id)))
}

const normalize = (s: string) => s.toLocaleLowerCase('ru').replace(/ё/g, 'е')

export function findPurchases(rows: Row[], query: string, resultsOnly: boolean, order: Order): Row[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  const matches = rows.filter(r => {
    if (resultsOnly && r.fp == null) return false
    if (!terms.length) return true
    const text = normalize([r.n, r.t, r.cid, r.c, r.sup, r.rg, r.mt, r.mo, lawLabel(r.law)].join(' '))
    return terms.every(term => text.includes(term))
  })
  return matches.sort((a, b) => {
    if (order === 'price') return (b.p ?? -1) - (a.p ?? -1)
    if (order === 'drop') return (b.dp ?? -1) - (a.dp ?? -1)
    return (b.mo ?? '').localeCompare(a.mo ?? '')
  })
}

export function totals(rows: Row[]) {
  let initial = 0, priced = 0, outcomes = 0
  for (const row of rows) {
    if (row.p != null) {
      initial += Math.round(row.p * 100)
      priced++
    }
    if (row.fp != null) outcomes++
  }
  return { initial: priced ? initial / 100 : null, priced, outcomes }
}

function cell(value: string | number | null) {
  const raw = String(value ?? '')
  // Текст из справочника при открытии CSV не должен становиться формулой.
  const text = typeof value === 'string' && /^\s*[=+@-]/.test(raw) ? "'" + raw : raw
  return /[";,\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

export function purchasesCSV(rows: Row[], includeResults = false) {
  const head = ['number', 'law', 'method', 'price_rub', 'region', 'month', 'stage', 'customer', 'customer_id']
  if (includeResults) head.push('object', 'winner_price_rub', 'drop_percent', 'supplier')
  return '\uFEFF' + [head.join(';'), ...rows.map(r => {
    const values = [r.n, lawLabel(r.law), r.mt, r.p, r.rg, r.mo, r.st, r.c, r.cid]
    if (includeResults) values.push(r.t, r.fp, r.dp, r.sup)
    return values.map(cell).join(';')
  })].join('\r\n')
}

export function downloadPurchases(rows: Row[], shortlist = false) {
  const file = new Blob([purchasesCSV(rows, shortlist)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = (shortlist ? 'podborka_' : 'goszakaz_') + rows.length + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
