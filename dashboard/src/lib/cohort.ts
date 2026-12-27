import type { Row } from './types'

export function quantile(values: number[], fraction: number): number | null {
  if (!values.length) return null
  if (fraction < 0 || fraction > 1 || !Number.isFinite(fraction)) throw new RangeError('fraction must be in [0, 1]')
  const sorted = [...values].sort((a, b) => a - b)
  const position = (sorted.length - 1) * fraction
  const low = Math.floor(position)
  return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low)
}

export function describeCohort(rows: Row[]) {
  const prices = rows.filter(r => r.p !== null && Number.isFinite(r.p) && r.p >= 0)
  const drops = rows.filter(r => r.dp !== null && Number.isFinite(r.dp) && r.dp >= 0 && r.dp <= 100).map(r => r.dp as number)
  const volume = prices.reduce((sum, r) => sum + (r.p as number), 0)
  const customers = new Map<string, number>()
  let identifiedVolume = 0
  for (const row of prices) {
    if (!row.cid) continue
    identifiedVolume += row.p as number
    customers.set(row.cid, (customers.get(row.cid) ?? 0) + (row.p as number))
  }
  const ids = rows.map(r => r.n).filter(Boolean)
  return {
    count: rows.length,
    pricedCount: prices.length,
    missingPriceCount: rows.length - prices.length,
    volume,
    outcomeCount: drops.length,
    outcomeCoverage: rows.length ? drops.length / rows.length * 100 : null,
    invalidOutcomeCount: rows.filter(r => r.dp !== null && (!Number.isFinite(r.dp) || r.dp < 0 || r.dp > 100)).length,
    dropQ25: quantile(drops, .25),
    dropMedian: quantile(drops, .5),
    dropQ75: quantile(drops, .75),
    customerCount: customers.size,
    customerVolumeCoverage: volume > 0 ? identifiedVolume / volume * 100 : null,
    topCustomerShare: volume > 0 && customers.size ? Math.max(...customers.values()) / volume * 100 : null,
    duplicateNumbers: ids.length - new Set(ids).size,
  }
}

export type CohortSummary = ReturnType<typeof describeCohort>

export function compareCohorts(current: CohortSummary, baseline: CohortSummary) {
  // Разности процентов выражены в процентных пунктах. Пропуски не превращаем в ноль.
  const difference = (a: number | null, b: number | null) => a === null || b === null ? null : a - b
  return {
    count: current.count - baseline.count,
    volume: current.volume - baseline.volume,
    coveragePoints: difference(current.outcomeCoverage, baseline.outcomeCoverage),
    medianPoints: difference(current.dropMedian, baseline.dropMedian),
    concentrationPoints: difference(current.topCustomerShare, baseline.topCustomerShare),
  }
}
