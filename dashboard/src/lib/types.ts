// Одна строка выборки из rows.json (короткие ключи ради размера файла).
export interface Row {
  n: string          // номер закупки в ЕИС
  t: string          // предмет закупки из извещения
  law: '44' | '223'  // закон
  mt: string         // способ закупки (короткий ярлык)
  p: number | null   // НМЦК, ₽
  fp: number | null  // финальная цена (предложение победителя), ₽ — реальный исход
  dp: number | null  // снижение цены на торгах, % — реальная конкуренция ex-post
  rg: string | null  // регион (по адресу/ИНН заказчика — структурный код, не эвристика)
  mo: string | null  // месяц размещения, 'YYYY-MM'
  st: string         // стадия процедуры
  cid: string        // один ключ заказчика для Парето, фильтра и досье
  c: string          // заказчик (сокращённо)
  sup: string | null // поставщик-победитель (из реестра контрактов), если известен
}

export interface RowsFile {
  source: string
  generated_period: [string, string]
  suppliers: Supplier[]
  rows: Row[]
}

export interface Supplier {
  inn: string; name: string; status: string
  contracts: number; sum: number
  customers: { id: string; name: string; sum: number; share: number }[]
  top1_share: number; regions: string[]; region_count: number; home_share: number
  drop_median: number | null; drop_n: number
  recent: number; prev: number
  axes: { price: number; volume: number; tempo: number; reach: number; entrench: number }
  threat: number; rising: boolean; type: ArchType
}
export type ArchType = 'damper' | 'insider' | 'giant' | 'entrencher' | 'sporadic'
