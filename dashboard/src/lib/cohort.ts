import type { Row } from './types'

function interpolate(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null
  const position = (sorted.length - 1) * fraction
  const low = Math.floor(position)
  return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low)
}

export function quantile(values: number[], fraction: number): number | null {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new RangeError('fraction must be in [0, 1]')
  return interpolate(values.filter(Number.isFinite).sort((a, b) => a - b), fraction)
}

export function describeCohort(rows: Row[]) {
  const ids = new Set<string>()
  const customers = new Map<string, number>()
  const drops: number[] = []
  let duplicateNumbers = 0
  let invalidOutcomeCount = 0
  let pricedCount = 0
  let volume = 0
  let identifiedVolume = 0
  let largestCustomer = 0
  for (const row of rows) {
    const id = row.n?.trim()
    if (id) {
      if (ids.has(id)) duplicateNumbers++
      ids.add(id)
    }

    // Нулевое снижение — известный исход. Отсутствие протокола не
    // добавляет наблюдений в распределение и не считается ошибкой.
    const drop = row.dp
    if (drop != null) {
      if (Number.isFinite(drop) && drop >= 0 && drop <= 100) drops.push(drop)
      else invalidOutcomeCount++
    }

    // Суммируем в копейках, чтобы одинаковые суммы, разбитые на разные
    // лоты, не давали ложную разницу из-за округления чисел с плавающей точкой.
    if (row.p == null || !Number.isFinite(row.p) || row.p < 0) continue
    const amount = Math.round(row.p * 100)
    if (!Number.isSafeInteger(amount)) continue
    pricedCount++
    volume += amount

    // При отсутствии ИНН и кода ЕИС сборщик создаёт ключ отдельного лота.
    // Стоимость остаётся в знаменателе, сам лот заказчиком не становится.
    const customer = row.cid?.trim()
    if (!customer || customer.startsWith('lot:')) continue
    identifiedVolume += amount
    const sum = (customers.get(customer) ?? 0) + amount
    customers.set(customer, sum)
    largestCustomer = Math.max(largestCustomer, sum)
  }

  drops.sort((a, b) => a - b)
  return {
    count: rows.length,
    pricedCount,
    missingPriceCount: rows.length - pricedCount,
    volume: volume / 100,
    outcomeCount: drops.length,
    outcomeCoverage: rows.length ? drops.length / rows.length * 100 : null,
    invalidOutcomeCount,
    dropQ25: interpolate(drops, 0.25),
    dropMedian: interpolate(drops, 0.5),
    dropQ75: interpolate(drops, 0.75),
    customerCount: customers.size,
    customerVolumeCoverage: volume > 0 ? identifiedVolume / volume * 100 : null,
    topCustomerShare: volume > 0 && customers.size ? largestCustomer / volume * 100 : null,
    duplicateNumbers,
  }
}

export type CohortSummary = ReturnType<typeof describeCohort>

export function compareCohorts(current: CohortSummary, baseline: CohortSummary) {
  // Разности процентов выражены в процентных пунктах. Пропуски не превращаем в ноль.
  const difference = (a: number | null, b: number | null) => a === null || b === null ? null : a - b
  return {
    count: current.count - baseline.count,
    volume: (Math.round(current.volume * 100) - Math.round(baseline.volume * 100)) / 100,
    coveragePoints: difference(current.outcomeCoverage, baseline.outcomeCoverage),
    medianPoints: difference(current.dropMedian, baseline.dropMedian),
    concentrationPoints: difference(current.topCustomerShare, baseline.topCustomerShare),
  }
}
