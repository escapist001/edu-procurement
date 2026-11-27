import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterRows, paretoAgg } from '../src/lib/agg.ts'

const filters = { law: [], method: [], seg: [], region: null, month: null, customer: null, noOutliers: false }
const rows = [
  { cid: 'inn:111', c: 'Школа', p: 100 },
  { cid: 'inn:111', c: 'Школа', p: 200 },
  { cid: 'inn:222', c: 'Школа', p: 500 },
]

test('Парето разделяет одинаковые подписи и собирает суммы по ключу', () => {
  assert.deepEqual(paretoAgg(rows).map(r => [r.cid, r.sum]), [['inn:222', 500], ['inn:111', 300]])
})

test('новая ссылка на заказчика оставляет только его закупки', () => {
  assert.equal(filterRows(rows, { ...filters, customer: 'inn:111' }).length, 2)
})

test('сохранённый до обновления срез по подписи сохраняет прежний охват', () => {
  assert.equal(filterRows(rows, { ...filters, customer: 'Школа' }).length, 3)
})
