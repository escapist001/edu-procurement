import { num } from '../lib/format'
import type { ReactNode } from 'react'

const periodLabel = (ym: string) => {
  if (!ym) return ''
  const [year, month] = ym.split('-').map(Number)
  return new Intl.DateTimeFormat('ru', { month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1)).replace(/ г\.$/, '')
}

export function Header({ period, records, withOutcome, children }: {
  period: [string, string]; records: number; withOutcome: number; children?: ReactNode
}) {
  return (
    <header className="masthead">
      <div className="wrap">
        <div className="mast-nav">
          <span className="wordmark"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />Радар госзаказа</span>
          <nav aria-label="Разделы аналитики">
            {[['atlas', 'Карта'], ['auctions', 'Торги'], ['suppliers', 'Поставщики']].map(([id, label]) => (
              <button key={id} onClick={() => {
                const target = document.getElementById(id)
                target?.focus({ preventScroll: true })
                target?.scrollIntoView({ block: 'start' })
              }}>{label}</button>
            ))}
            {children}
          </nav>
        </div>
        <div className="mast-title">
          <div><h1>Атлас закупок</h1><p>Учебное оборудование <span>·</span> 44-ФЗ и 223-ФЗ</p></div>
          <div className="mast-source">
            <strong>{periodLabel(period[0])} — {periodLabel(period[1])}</strong>
            <span>ЕИС · закупки: {num(records)} · с ценой победителя: {num(withOutcome)}</span>
          </div>
        </div>
      </div>
    </header>
  )
}
