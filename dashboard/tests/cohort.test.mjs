import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { filterRows, paretoAgg, priced } from '../src/lib/agg.ts'
import { describeCohort, compareCohorts, quantile } from '../src/lib/cohort.ts'
import { median } from '../src/lib/format.ts'

const row = (p, dp, cid = 'inn:A', n = '1') => ({ p, dp, cid, n, c: 'Школа' })

test('empty samples have no coverage, quartiles or customer concentration', () => {
  const empty = describeCohort([])
  assert.equal(empty.count, 0)
  assert.equal(empty.outcomeCoverage, null)
  assert.equal(empty.dropQ25, null)
  assert.equal(empty.dropMedian, null)
  assert.equal(empty.dropQ75, null)
  assert.equal(empty.topCustomerShare, null)
  assert.equal(empty.customerVolumeCoverage, null)
})

test('no recorded results means zero coverage, not a zero median', () => {
  const result = describeCohort([row(100, null), row(200, undefined, 'inn:B', '2')])
  assert.equal(result.outcomeCoverage, 0)
  assert.equal(result.dropMedian, null)
  assert.equal(result.invalidOutcomeCount, 0)
  assert.equal(result.volume, 300)
})

test('a single zero reduction is a valid observation, including in the quartiles', () => {
  const result = describeCohort([row(100, 0), row(200, null, 'inn:B', '2')])
  assert.equal(result.outcomeCoverage, 50)
  assert.deepEqual([result.dropQ25, result.dropMedian, result.dropQ75], [0, 0, 0])
})

test('prices and outcomes are checked independently, including out-of-range values', () => {
  const result = describeCohort([
    row(-1, -5), row(Infinity, 101), row(null, NaN), row(NaN, 100),
    row(0, null), row(120, Infinity), row(90, 0), row(Number.MAX_VALUE, null),
  ])
  assert.equal(result.invalidOutcomeCount, 4)
  assert.equal(result.outcomeCount, 2)
  assert.equal(result.outcomeCoverage, 25)
  assert.deepEqual([result.dropQ25, result.dropMedian, result.dropQ75], [25, 50, 75])
  assert.equal(result.pricedCount, 3)
  assert.equal(result.missingPriceCount, 5)
  assert.equal(result.volume, 210)
})

test('zero or unknown budgets cannot yield a customer percentage', () => {
  for (const p of [null, 0, -1, Infinity]) {
    const sample = describeCohort([row(p, null)])
    assert.equal(sample.pricedCount, p === 0 ? 1 : 0)
    assert.equal(sample.volume, 0)
    assert.equal(sample.customerVolumeCoverage, null)
    assert.equal(sample.topCustomerShare, null)
  }
})

test('quartiles interpolate finite observations without reordering the input', () => {
  const values = [30, 0, 20, 10]
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map((q) => quantile(values, q)), [0, 7.5, 15, 22.5, 30])
  assert.deepEqual(values, [30, 0, 20, 10])
  assert.equal(quantile([9], 0.75), 9)
  assert.equal(quantile([NaN, 2, Infinity, 4], 0.5), 3)
  assert.equal(quantile([NaN, Infinity], 0.5), null)
  for (const q of [NaN, -0.01, 1.01, Infinity]) assert.throws(() => quantile([], q), RangeError)
})

test('customer keys merge purchases without merging identical display names', () => {
  const result = describeCohort([row(100, 0), row(200, 20, 'inn:A', '2'), row(700, 30, 'inn:B', '3')])
  assert.equal(result.customerCount, 2)
  assert.equal(result.customerVolumeCoverage, 100)
  assert.equal(result.topCustomerShare, 70)
})

test('blank keys and lot-level fallback IDs retain their budget but do not identify a customer', () => {
  for (const key of ['', '   ', 'lot:2']) {
    const result = describeCohort([row(100, 10), row(300, 20, key, '2')])
    assert.equal(result.customerCount, 1)
    assert.equal(result.customerVolumeCoverage, 25)
    assert.equal(result.topCustomerShare, 25)
    const unknown = describeCohort([row(300, 20, key)])
    assert.equal(unknown.customerVolumeCoverage, 0)
    assert.equal(unknown.topCustomerShare, null)
  }
})

test('duplicate numbers are flagged without removing purchases or counting blank identifiers', () => {
  const result = describeCohort(['1', '1', ' 1 ', '', ' '].map((id) => row(100, 5, 'inn:A', id)))
  assert.equal(result.duplicateNumbers, 2)
  assert.equal(result.count, 5)
  assert.equal(result.volume, 500)
})

test('price totals and signed differences keep kopecks, including on large orders', () => {
  const split = describeCohort([row(0.1, null), row(0.2, null, 'inn:A', '2')])
  const single = describeCohort([row(0.3, null)])
  assert.equal(split.volume, 0.3)
  assert.equal(split.topCustomerShare, 100)
  assert.equal(compareCohorts(split, single).volume, 0)
  const a = describeCohort([row(1_900_000_000.01, null)])
  const b = describeCohort([row(1_900_000_000.02, null)])
  assert.equal(compareCohorts(b, a).volume, 0.01)
  assert.equal(compareCohorts(a, b).volume, -0.01)
})

test('percentage points use current minus baseline and remain unknown without observations', () => {
  const a = describeCohort([row(100, 20)])
  const b = describeCohort([row(100, 10), row(100, null, 'inn:B', '2')])
  assert.deepEqual(compareCohorts(a, b), {
    count: -1, volume: -100, coveragePoints: 50, medianPoints: 10, concentrationPoints: 50,
  })
  const unknown = compareCohorts(a, describeCohort([]))
  assert.equal(unknown.medianPoints, null)
  assert.equal(unknown.coveragePoints, null)
  assert.equal(unknown.concentrationPoints, null)
})

test('saved baseline is independent of later edits to the source rows', () => {
  const rows = [row(100, 10)]
  const baseline = describeCohort(rows)
  rows[0].p = 200
  rows.push(row(200, 30, 'inn:B', '2'))
  assert.equal(baseline.count, 1)
  assert.equal(baseline.volume, 100)
  assert.equal(baseline.dropMedian, 10)
})

test('the published snapshot agrees with dashboard filters, KPIs and Pareto totals', () => {
  const { rows } = JSON.parse(readFileSync(new URL('../public/rows.json', import.meta.url), 'utf8'))
  for (const law of [[], ['44'], ['223']]) {
    const selection = filterRows(rows, { law, method: [], seg: [], region: null, month: null, customer: null, noOutliers: false })
    const summary = describeCohort(selection)
    const results = selection.filter((r) => r.dp != null).map((r) => r.dp)
    const identified = selection.filter((r) => r.cid && !r.cid.startsWith('lot:'))
    const customers = paretoAgg(identified)
    assert.equal(summary.duplicateNumbers, 0)
    assert.equal(summary.outcomeCount, results.length)
    assert.equal(summary.dropMedian, results.length ? median(results) : null)
    assert.equal(summary.volume, priced(selection).reduce((sum, price) => sum + price, 0))
    assert.equal(summary.customerCount, customers.length)
    assert.equal(summary.topCustomerShare, summary.volume && customers.length ? customers[0].sum / summary.volume * 100 : null)
  }
})
