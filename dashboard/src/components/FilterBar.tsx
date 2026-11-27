import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Scenarios } from './Scenarios'
import { customerLabel } from '../lib/agg'
import { SEGS, lawLabel, methodShort, METHOD_ORDER, monLabel } from '../lib/format'

export function FilterBar({ regions }: { regions: string[] }) {
  const s = useStore()
  const [draft, setDraft] = useState(s.region ?? '')
  const [expanded, setExpanded] = useState(false)
  useEffect(() => setDraft(s.region ?? ''), [s.region])

  const chips: { key: string; label: string; clear: () => void }[] = []
  s.law.forEach((k) => chips.push({ key: 'law' + k, label: lawLabel(k), clear: () => s.toggle('law', k) }))
  s.method.forEach((k) => chips.push({ key: 'm' + k, label: k, clear: () => s.toggle('method', k) }))
  s.seg.forEach((k) => chips.push({ key: 'seg' + k, label: (SEGS.find((x) => x.k === k)?.label ?? k), clear: () => s.toggle('seg', k) }))
  if (s.region) chips.push({ key: 'rg', label: 'Регион: ' + s.region, clear: () => s.set('region', null) })
  if (s.month) chips.push({ key: 'mo', label: 'Месяц: ' + monLabel(s.month), clear: () => s.set('month', null) })
  if (s.customer) chips.push({ key: 'c', label: 'Заказчик: ' + customerLabel(s.rows, s.customer), clear: () => s.set('customer', null) })
  if (s.noOutliers) chips.push({ key: 'out', label: 'без мегалотов', clear: () => s.toggleOutliers() })

  return (
    <div className="filterbar">
      <div className="wrap">
        <div className="filter-glass">
          <div className="fb-primary">
            <div className="fb-group region-group">
              <span className="fb-label">Регион</span>
              <span className="region-in">
                <input
                  list="regions"
                  placeholder="Все регионы"
                  aria-label="Регион"
                  value={draft}
                  onBlur={() => setDraft(s.region ?? '')}
                  onChange={(e) => {
                    const value = e.target.value
                    setDraft(value)
                    const match = regions.find((r) => r.toLocaleLowerCase('ru') === value.trim().toLocaleLowerCase('ru'))
                    if (!value || match) s.hydrate({ region: match ?? null })
                  }}
                />
                <datalist id="regions">
                  {regions.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </span>
            </div>
            <button className="filter-toggle" aria-controls="extra-filters" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 6h7m4 0h5M2 14h3m4 0h9"/><circle cx="11" cy="6" r="2"/><circle cx="7" cy="14" r="2"/></svg>
              Все фильтры
            </button>
            {chips.length > 0 && <button className="filter-reset" onClick={() => { setDraft(''); s.reset() }}>Сбросить</button>}
          </div>
          <div id="extra-filters" className="fb-in" hidden={!expanded}>
            <div className="fb-group">
              <span className="fb-label">Закон</span>
              <div className="seg">
                {(['44', '223'] as const).map((k) => (
                  <button key={k} aria-pressed={s.law.includes(k)} className={s.law.includes(k) ? 'on' : ''} onClick={() => s.toggle('law', k)}>
                    {lawLabel(k)}
                  </button>
                ))}
              </div>
            </div>
            <div className="fb-group">
              <span className="fb-label">Способ</span>
              <div className="seg">
                {METHOD_ORDER.map((m) => (
                  <button key={m} title={m} aria-pressed={s.method.includes(m)} className={s.method.includes(m) ? 'on' : ''} onClick={() => s.toggle('method', m)}>
                    {methodShort(m)}
                  </button>
                ))}
              </div>
            </div>
            <div className="fb-group">
              <span className="fb-label">Чек</span>
              <div className="seg">
                {SEGS.map((seg) => (
                  <button key={seg.k} aria-pressed={s.seg.includes(seg.k)} className={s.seg.includes(seg.k) ? 'on' : ''} onClick={() => s.toggle('seg', seg.k)}>
                    {seg.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="fb-group">
              <span className="fb-label">Аномалии</span>
              <div className="seg">
                <button aria-pressed={s.noOutliers} className={s.noOutliers ? 'on' : ''} onClick={s.toggleOutliers}>
                  Без мегалотов
                </button>
              </div>
            </div>
            <Scenarios />
          </div>
          {chips.some((c) => c.key !== 'rg') && (
            <div className="chips">
              {chips.filter((c) => c.key !== 'rg').map((c) => (
                <span className="chip" key={c.key}>
                  {c.label}
                  <button aria-label="убрать" onClick={c.clear}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
