import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { lawLabel, monLabel, num } from '../lib/format'
import { downloadPurchases, findPurchases, selection, totals } from '../lib/register'
import type { Order } from '../lib/register'
import type { Row } from '../lib/types'
import './register.css'

const KEY = 'radar.shortlist.v1'
const PAGE = 30
const rubles = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const price = (amount: number | null) => amount == null ? '—' : rubles.format(amount) + ' ₽'

function load(rows: Row[]) {
  try {
    return { ids: selection(localStorage.getItem(KEY), rows), error: '' }
  } catch {
    return { ids: new Set<string>(), error: 'Не удалось прочитать подборку из браузера.' }
  }
}

type Props = { rows: Row[]; all: Row[] }

export function Register({ rows, all }: Props) {
  const [saved, save] = useState(() => load(all))
  const [open, show] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  function update(ids: Set<string>) {
    try {
      localStorage.setItem(KEY, JSON.stringify([...ids]))
      save({ ids, error: '' })
    } catch {
      save({ ids, error: 'Браузер не сохранил изменения. Скачай CSV до перезагрузки.' })
    }
  }

  return <>
    <button className="reg-trigger" aria-haspopup="dialog" onClick={() => {
      show(true)
      dialog.current?.showModal()
    }}>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <rect x="2" y="2" width="16" height="16" rx="3" /><path d="M2 7h16M7 7v11M2 12.5h16" />
      </svg>
      Реестр{saved.ids.size > 0 && <b>{num(saved.ids.size)}</b>}
    </button>
    {createPortal(
      <dialog ref={dialog} className="register" aria-labelledby="register-title" onClose={() => show(false)}>
        {open && <Ledger rows={rows} all={all} ids={saved.ids} error={saved.error}
          update={update} close={() => dialog.current?.close()} />}
      </dialog>, document.body)}
  </>
}

type LedgerProps = Props & {
  ids: Set<string>
  error: string
  update: (ids: Set<string>) => void
  close: () => void
}

function Ledger({ rows, all, ids, error, update, close }: LedgerProps) {
  const [query, search] = useState('')
  const [onlySaved, switchView] = useState(false)
  const [withResult, toggleResult] = useState(false)
  const [order, sort] = useState<Order>('recent')
  const [limit, setLimit] = useState(PAGE)
  const [confirm, ask] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const picked = useMemo(() => all.filter(row => ids.has(row.n)), [all, ids])
  const sum = useMemo(() => totals(picked), [picked])
  const source = onlySaved ? picked : rows
  const found = useMemo(() => findPurchases(source, query, withResult, order), [source, query, withResult, order])

  function resetPage() {
    if (list.current) list.current.scrollTop = 0
    setLimit(PAGE)
    ask(false)
  }
  function view(saved: boolean) {
    if (saved === onlySaved) return
    switchView(saved)
    search('')
    toggleResult(false)
    resetPage()
  }
  function toggle(id: string) {
    const next = new Set(ids)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    ask(false)
    update(next)
  }
  return <>
    <div className="reg-top">
      <div className="reg-heading">
        <h2 id="register-title">Реестр закупок</h2>
        <button aria-label="Закрыть реестр" className="reg-close" onClick={close}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4" stroke="currentColor" strokeWidth="1.6" /></svg>
        </button>
      </div>
      <div className="reg-tools">
        <div className="reg-switch" role="group" aria-label="Список закупок">
          <button aria-pressed={!onlySaved} onClick={() => view(false)}>По фильтрам <b>{num(rows.length)}</b></button>
          <button aria-pressed={onlySaved} onClick={() => view(true)}>Подборка <b>{num(picked.length)}</b></button>
        </div>
        <label className="reg-search">
          <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6" /><path d="M12.5 12.5l5 5" />
          </svg>
          <input type="search" aria-label="Поиск по закупкам" placeholder="Предмет закупки, номер ЕИС, ИНН"
            value={query} onChange={event => { search(event.target.value); resetPage() }} />
        </label>
      </div>
      <div className="reg-options">
        <span role="status">Найдено {num(found.length)}</span>
        <label><input type="checkbox" checked={withResult} onChange={() => { toggleResult(!withResult); resetPage() }} />
          С ценой победителя</label>
        <select value={order} aria-label="Сортировка закупок" onChange={event => { sort(event.target.value as Order); resetPage() }}>
          <option value="recent">Новые сверху</option>
          <option value="price">По сумме НМЦК</option>
          <option value="drop">По снижению</option>
        </select>
      </div>
    </div>
    <div className="reg-results" ref={list} role="group" aria-label="Закупки">
      <div className="reg-grid reg-labels" aria-hidden="true">
        <span>Предмет закупки и номер ЕИС</span><span>Регион и месяц</span><span>НМЦК</span>
        <span>Цена победителя</span><span>Снижение</span>
      </div>
      {found.slice(0, limit).map(row => (
        <label className="reg-grid reg-item" key={row.n}>
          <input type="checkbox" checked={ids.has(row.n)} onChange={() => toggle(row.n)}
            aria-label={'Закупка ' + row.n} aria-describedby={'lot-' + row.n} />
          <span className="reg-buyer" id={'lot-' + row.n}>
            <strong>{row.t || row.c}</strong>
            <small>{row.n} · {lawLabel(row.law)}</small>
            <small className="reg-customer">{row.c}{row.c.length >= 44 && '…'}</small>
          </span>
          <span className="reg-where">{row.rg || 'Регион неизвестен'}<small>{monLabel(row.mo)} · {row.mt}</small></span>
          <span className="reg-price"><small>НМЦК</small>{price(row.p)}</span>
          <span className="reg-price"><small>Победитель</small>{price(row.fp)}</span>
          <span className="reg-drop">{row.dp == null ? '—' : rubles.format(row.dp) + '%'}</span>
          {row.sup && <small className="reg-supplier">Поставщик · {row.sup}</small>}
        </label>
      ))}
      {!found.length && <div className="reg-empty">
        {onlySaved && !picked.length ? 'Пока пусто. Отметь нужные закупки в списке «По фильтрам».'
          : !source.length ? 'Закупок нет. Измени фильтры на карте.'
          : 'Совпадений нет. Попробуй другой запрос или убери условие по цене.'}
      </div>}
      {limit < found.length && <button className="reg-more" onClick={() => setLimit(limit + PAGE)}>
        Показать ещё {num(Math.min(PAGE, found.length - limit))}
      </button>}
    </div>
    <div className="reg-bottom">
      <div className="reg-total" role="status">
        <strong>{picked.length ? 'В подборке · ' + num(picked.length) : 'Отметь нужные закупки'}</strong>
        {picked.length > 0 && <b>НМЦК · {price(sum.initial)}</b>}
        <small>{picked.length ? 'Известна цена победителя у ' + num(sum.outcomes) + ' из ' + num(picked.length)
          + (sum.priced < picked.length ? ' · Без НМЦК ' + num(picked.length - sum.priced) : '')
          : 'Подборка сохранится в этом браузере.'}</small>
      </div>
      {confirm ? <div className="reg-actions">
        <button onClick={() => ask(false)}>Отмена</button>
        <button className="reg-confirm" onClick={() => { update(new Set()); ask(false); view(false) }}>Убрать все отметки</button>
      </div> : <div className="reg-actions">
        <button disabled={!picked.length} onClick={() => ask(true)}>Очистить</button>
        <button className="reg-save" disabled={!picked.length} onClick={() => downloadPurchases(picked, true)}>
          <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.7" aria-hidden="true">
            <path d="M10 1v12M5 8l5 5 5-5M2 13v5h16v-5" />
          </svg>
          Скачать CSV
        </button>
      </div>}
      {error && <span role="alert">{error}</span>}
    </div>
  </>
}
