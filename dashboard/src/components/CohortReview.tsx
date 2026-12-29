import { useMemo, useState } from 'react'
import type { Row } from '../lib/types'
import type { Filters } from '../store'
import { compareCohorts, describeCohort } from '../lib/cohort'
import type { CohortSummary } from '../lib/cohort'
import { moneyR, num } from '../lib/format'

type Group = { summary: CohortSummary; context: string; filters: Filters }
type Props = { rows: Row[]; context: string; filters: Filters; restore: (f: Filters) => void }
const pct = (n: number | null) => n === null ? 'Нет данных' : n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '%'
const signed = (n: number | null, suffix = '') => n === null ? '—' :
  (n > 0 ? '+' : '') + n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + suffix
const spread = (s: CohortSummary) => s.outcomeCount < 2 ? '—' : pct(s.dropQ25) + ' – ' + pct(s.dropQ75)

function caution(s: CohortSummary) {
  if (!s.count) return 'Под эти фильтры закупок нет'
  if (!s.outcomeCount) return 'Нет цен победителей'
  if (s.outcomeCount < 20) return 'Мало результатов для сравнения медиан'
  return ''
}

export function CohortReview({ rows, context, filters, restore }: Props) {
  const summary = useMemo(() => describeCohort(rows), [rows])
  const current = { context, summary, filters }
  const [baseline, setBaseline] = useState<Group | null>(null)
  if (!baseline) return (
    <section className="cohort-bar" id="cohort-review" aria-label="Сравнить выборки">
      <div><strong>Сравнить две выборки</strong><span>Запомни первую и поменяй фильтры</span></div>
      <button className="btn-ghost" disabled={!summary.count} onClick={() => setBaseline(current)}>Запомнить выборку</button>
    </section>
  )
  const a = baseline.summary
  const b = summary
  const delta = compareCohorts(b, a)
  const metrics = [
    ['Закупки', num(a.count), num(b.count), signed(delta.count)],
    ['Сумма НМЦК', a.pricedCount ? moneyR(a.volume) : 'Нет цен', b.pricedCount ? moneyR(b.volume) : 'Нет цен',
      a.pricedCount && b.pricedCount ? (delta.volume > 0 ? '+' : '') + moneyR(delta.volume) : '—'],
    ['Известна цена победителя', num(a.outcomeCount), num(b.outcomeCount), signed(b.outcomeCount - a.outcomeCount)],
    ['Доля известных итогов', pct(a.outcomeCoverage), pct(b.outcomeCoverage), signed(delta.coveragePoints, ' п. п.')],
    ['Медиана снижения цены', pct(a.dropMedian), pct(b.dropMedian), signed(delta.medianPoints, ' п. п.')],
    ['Средние 50% снижений', spread(a), spread(b), '—'],
    ['Доля крупнейшего заказчика', pct(a.topCustomerShare), pct(b.topCustomerShare), signed(delta.concentrationPoints, ' п. п.')],
  ]
  function download() {
    const report = { schemaVersion: 1, baseline, current, difference: { ...delta,
      volume: a.pricedCount && b.pricedCount ? delta.volume : null },
      notes: 'Разность B − A. Доли сравниваются в процентных пунктах. Учитываются только известные цены. Выборки могут пересекаться.' }
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'procurement-comparison.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="panel cohort" id="cohort-review" aria-labelledby="cohort-title">
    <header>
      <h2 id="cohort-title">Сравнение выборок</h2>
      <div className="cohort-actions">
        <button className="btn-ghost" disabled={!b.count} onClick={() => { setBaseline(current); restore(baseline.filters) }}>Поменять местами</button>
        <button className="btn-ghost" onClick={download}>Скачать JSON</button>
        <button className="btn-ghost" onClick={() => setBaseline(null)}>Сбросить сравнение</button>
      </div>
    </header>
    <div className="cohort-pair" role="status">
      {[baseline, current].map(({ summary: s, context: label }, i) => <div key={i}>
        <strong>{i ? 'B' : 'A'}</strong>
        <div><b>{label}</b>
          <div className="cohort-scale" aria-hidden="true"><i style={{transform: 'scaleX(' + (s.outcomeCoverage ?? 0) / 100 + ')'}} /></div>
          <span>Известны итоги {num(s.outcomeCount)} из {num(s.count)} · {pct(s.outcomeCoverage)}</span>
          {caution(s) && <em>{caution(s)}</em>}
        </div>
      </div>)}
    </div>
    <table><thead><tr><th scope="col">Показатель</th><th scope="col">A</th><th scope="col">B</th><th scope="col">B − A</th></tr></thead>
      <tbody>{metrics.map(([label, left, right, diff]) => <tr key={label}>
        <th scope="row">{label}</th><td>{left}</td><td>{right}</td><td>{diff}</td>
      </tr>)}</tbody>
    </table>
    <details><summary>Как читать сравнение</summary>
      <p>Фильтры над таблицей меняют B. Выборка A останется до сброса сравнения или перезагрузки страницы. Обе выборки могут включать одни и те же закупки.</p>
      <p>Для медианы и квартилей нужны известные снижения от 0 до 100%. При числе итогов меньше 20 показываем предупреждение. Доля заказчика считается по сумме начальных цен. Разницу долей показываем в процентных пунктах.</p>
      <p>Без начальной цены в A и B соответственно {num(a.missingPriceCount)} и {num(b.missingPriceCount)}. Повторных номеров {num(a.duplicateNumbers)} и {num(b.duplicateNumbers)}.</p>
    </details>
  </section>
}
