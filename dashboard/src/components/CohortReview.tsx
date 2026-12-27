import { useMemo, useState } from 'react'
import type { Row } from '../lib/types'
import { compareCohorts, describeCohort } from '../lib/cohort'
import type { CohortSummary } from '../lib/cohort'
import { moneyR, num } from '../lib/format'

const percentage = (n: number | null) => n === null ? 'Нет данных' : `${n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
const signed = (n: number | null, suffix = '') => n === null ? '—' : `${n > 0 ? '+' : ''}${n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}${suffix}`

export function CohortReview({ rows, context }: { rows: Row[]; context: string }) {
  const current = useMemo(() => describeCohort(rows), [rows])
  const [baseline, setBaseline] = useState<{ summary: CohortSummary; context: string } | null>(null)
  const delta = baseline ? compareCohorts(current, baseline.summary) : null
  const metrics = [
    { label: 'Закупки', value: num(current.count), before: baseline ? num(baseline.summary.count) : '—', delta: delta ? signed(delta.count) : '—' },
    { label: 'Сумма известных НМЦК', value: moneyR(current.volume), before: baseline ? moneyR(baseline.summary.volume) : '—', delta: delta ? `${delta.volume > 0 ? '+' : ''}${moneyR(delta.volume)}` : '—' },
    { label: 'Охват исходами', value: `${percentage(current.outcomeCoverage)} · ${num(current.outcomeCount)}`, before: baseline ? percentage(baseline.summary.outcomeCoverage) : '—', delta: delta ? signed(delta.coveragePoints, ' п. п.') : '—' },
    { label: 'Медиана снижения', value: percentage(current.dropMedian), before: baseline ? percentage(baseline.summary.dropMedian) : '—', delta: delta ? signed(delta.medianPoints, ' п. п.') : '—' },
    { label: 'Центральные 50% снижений', value: current.dropQ25 === null ? 'Нет данных' : `${percentage(current.dropQ25)} — ${percentage(current.dropQ75)}`, before: baseline?.summary.dropQ25 != null ? `${percentage(baseline.summary.dropQ25)} — ${percentage(baseline.summary.dropQ75)}` : '—', delta: '—' },
    { label: 'Доля крупнейшего заказчика', value: percentage(current.topCustomerShare), before: baseline ? percentage(baseline.summary.topCustomerShare) : '—', delta: delta ? signed(delta.concentrationPoints, ' п. п.') : '—' },
  ]
  function download() {
    const report = { schemaVersion: 1, current: { context, summary: current }, baseline, difference: delta,
      limitations: ['Снимок сохранённой выборки, не весь рынок.', 'Квартили — линейная интерполяция по известным исходам, не доверительный интервал.', 'Разность срезов не доказывает причинность; сравнивайте охват и состав.', 'Сумма НМЦК не равна выручке; отсутствие исхода не означает нулевое снижение.'] }
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = 'procurement-cohort-review.json'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="panel cohort-review" aria-labelledby="cohort-title" id="cohort-review">
    <div className="eyebrow">Проверка среза</div>
    <h2 id="cohort-title">Насколько сопоставимы цифры?</h2>
    <p className="how">Сохрани текущий срез, измени фильтры и сравни охват исходами, разброс снижения и концентрацию заказчиков.</p>
    <div className="cohort-actions">
      <button className="btn-ghost" disabled={!current.count} onClick={() => setBaseline({ summary: current, context })}>{baseline ? 'Заменить базовый срез' : 'Запомнить текущий срез'}</button>
      {baseline && <button className="btn-ghost" onClick={() => setBaseline(null)}>Убрать сравнение</button>}
      <button className="btn-ghost" onClick={download}>Скачать расчёт JSON</button>
    </div>
    <p className="cohort-context" role="status">Сейчас: {context}. {baseline ? `База: ${baseline.context} (${num(baseline.summary.count)} закупок).` : 'Базовый срез ещё не выбран.'}</p>
    <p className="cohort-scroll-note">Таблица прокручивается по горизонтали: справа — база и разность.</p><div className="cohort-table-wrap" tabIndex={0} role="region" aria-label="Сравнение срезов, таблица с горизонтальной прокруткой"><table className="cohort-table"><thead><tr><th>Показатель</th><th>Текущий срез</th><th>Базовый</th><th>Разность</th></tr></thead><tbody>{metrics.map(m => <tr key={m.label}><th scope="row">{m.label}</th><td>{m.value}</td><td>{m.before}</td><td>{m.delta}</td></tr>)}</tbody></table></div>
    <div className="cohort-notes">
      {current.outcomeCount < 20 && <p className="cohort-warning">Известных исходов меньше 20. Медиана может сильно меняться от одной закупки; это рабочий порог осторожности, не статистический тест.</p>}
      {current.duplicateNumbers > 0 && <p className="cohort-warning">Повторных номеров: {num(current.duplicateNumbers)}. Строки не удалены автоматически; объём может учитывать повторы.</p>}
      <p>Без корректной НМЦК: {num(current.missingPriceCount)}. Некорректных снижений вне 0–100%: {num(current.invalidOutcomeCount)}. Охват суммы ключами заказчиков: {percentage(current.customerVolumeCoverage)}.</p>
    </div>
    <details><summary>Как считаем и что нельзя заключить</summary><p>Охват = число корректных известных снижений / все строки среза. Медиана и квартили считаются только по известным значениям 0–100%. Квартили используют линейную интерполяцию позиции (n − 1) × q. Это описание выборки, не интервал уверенности.</p><p>Доля крупнейшего заказчика — его сумма НМЦК по единому ключу / сумма всех корректных известных НМЦК. Неизвестные ключи не угадываются по имени. Объём НМЦК не равен выручке. Различия могут объясняться составом и неполным охватом исходов, а не изменением конкуренции. База хранится только до обновления страницы; JSON содержит агрегаты и фильтры, без строк закупок.</p></details>
  </section>
}
