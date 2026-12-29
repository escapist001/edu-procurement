import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findPurchases, purchasesCSV, selection, totals } from '../src/lib/register.ts'

const rows = [
  { n: '0001', t: 'Учебные стенды', c: 'Школа', cid: 'inn:1234', rg: 'Орёл', mo: '2025-01', p: 100.1, fp: 100.1, dp: 0, law: '44' },
  { n: '0002', c: 'Институт', cid: 'inn:2345', rg: 'Омск', mo: '2025-03', p: null, fp: null, dp: null, law: '223' },
  { n: '0003', c: 'Университет', sup: 'ООО «Мир»', mo: '2025-02', p: 400.2, fp: 200.1, dp: 50, law: '44' },
]

test('выбор хранит номера с ведущими нулями, убирает повторы и устаревшие лоты', () => {
  assert.deepEqual([...selection('["0001","0001",2,"0004"]', rows)], ['0001'])
  assert.equal(selection(null, rows).size, 0)
  assert.throws(() => selection('{}', rows))
  assert.throws(() => selection('[', rows))
})

test('поиск по поставщику, ИНН и нескольким словам, порядок без изменения исходных данных', () => {
  assert.deepEqual(findPurchases(rows, 'ОРЕЛ школа 1234 стенд', false, 'price'), [rows[0]])
  assert.deepEqual(findPurchases(rows, 'мир 0003', false, 'recent'), [rows[2]])
  assert.deepEqual(findPurchases(rows, '', true, 'drop'), [rows[2], rows[0]])
  assert.deepEqual(findPurchases(rows, '', false, 'price'), [rows[2], rows[0], rows[1]])
  assert.deepEqual(findPurchases(rows, '', false, 'recent'), [rows[1], rows[2], rows[0]])
  assert.equal(rows[0].n, '0001')
})

test('НМЦК суммируется в копейках, отсутствие цены не подменяется нулём', () => {
  assert.deepEqual(totals(rows), { initial: 500.3, priced: 2, outcomes: 2 })
  assert.deepEqual(totals([rows[1]]), { initial: null, priced: 0, outcomes: 0 })
})

test('CSV подборки сохраняет нулевое снижение и экранирует сложные поля', () => {
  const csv = purchasesCSV([{ ...rows[0], c: 'Тест; "Один"', sup: '=1+2' }], true)
  assert.ok(csv.startsWith('\ufeffnumber;'))
  assert.ok(csv.includes('\r\n0001;44-ФЗ;'))
  assert.ok(csv.includes('"Тест; ""Один"""'))
  assert.ok(csv.endsWith(";100.1;0;'=1+2"))
  assert.ok(!purchasesCSV(rows).includes('winner_price_rub'))
})
