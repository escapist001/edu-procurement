import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { Row } from '../lib/types'
import { median, money, moneyR, num, pct } from '../lib/format'
import { useTip } from '../lib/tooltip'

// Проекция под Россию сделана вручную (равнопромежуточная с поправкой на косинус широты).
// Готовые d3-проекции для страны, тянущейся от 20° до 180°E и до полюса, дают артефакты
// (апекс конической/горизонт/разрыв на 180°). Простая линейная проекция предсказуема: без
// клякс и разрывов, а лёгкое искажение площадей для обзорной карты рынка несущественно.
const W = 900, H = 450

type Mode = 'money' | 'drop' | 'ease'
const MODES: { k: Mode; label: string; how: string; hue: [number, number, number] }[] = [
  { k: 'money', label: 'Бюджет', hue: [127, 207, 181],
    how: 'Сумма начальных цен закупок по региону заказчика.' },
  { k: 'drop', label: 'Снижение цены', hue: [242, 169, 59],
    how: 'Медианное снижение цены по протоколам. Для расчёта нужны исходы хотя бы трёх торгов.' },
  { k: 'ease', label: 'Открытость', hue: [70, 194, 203],
    how: 'Доля закупок, в которых заказчик использовал конкурентную процедуру.' },
]

interface Feat { region: string; d: string; cx: number; cy: number; area: number }

// короткое имя региона для подписи на карте
function shortReg(name: string): string {
  if (/Ханты-Мансийский/.test(name)) return 'Югра'
  if (/Ямало/.test(name)) return 'ЯНАО'
  return name
    .replace('Республика ', '').replace(' Республика', '')
    .replace(' автономный округ', '').replace(' автономная область', '')
    .replace(' область', '').replace(' край', '')
    .replace('город ', '').replace('г. ', '')
    .replace(/ — .*/, '').trim()
}
interface Agg { sum: number; count: number; drops: number[]; single: number }
type Ring = [number, number][]
type Geom =
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] }

export function ChoroplethMap({ rows, selected, onSelect }: {
  rows: Row[]; selected: string | null; onSelect: (r: string) => void
}) {
  const reduce = useReducedMotion()
  const tip = useTip()
  const [mode, setMode] = useState<Mode>('money')
  const [raw, setRaw] = useState<{ type: string; features: unknown[] } | null>(null)
  const loaded = useRef(false)

  // грузим geojson один раз
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    fetch(`${import.meta.env.BASE_URL}regions.geojson`)
      .then((r) => r.json())
      .then((fc) => setRaw(fc))
      .catch(() => setRaw(null))
  }, [])

  const { feats, vh } = useMemo<{ feats: Feat[]; vh: number }>(() => {
    if (!raw) return { feats: [], vh: H }
    // bbox всех точек
    let minLon = 999, maxLon = -999, minLat = 999, maxLat = -999
    for (const f of raw.features as { geometry: Geom }[]) {
      const g = f.geometry
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
      for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) {
        if (x < minLon) minLon = x; if (x > maxLon) maxLon = x
        if (y < minLat) minLat = y; if (y > maxLat) maxLat = y
      }
    }
    // Вписываем карту ЦЕЛИКОМ с сохранением аспекта (contain), а высоту кадра подгоняем под
    // карту — так Дальний Восток и Кавказ гарантированно не обрежутся. Масштаб задаёт ширина
    // (страна широкая); лёгкая коррекция долготы на косинус широты, чтобы не растянуть по X.
    const midLat = ((minLat + maxLat) / 2) * Math.PI / 180
    const cos = Math.max(0.62, Math.cos(midLat))
    const pad = 20
    const s = (W - pad * 2) / ((maxLon - minLon) * cos)
    const vhCalc = (maxLat - minLat) * s + pad * 2
    const px = (lon: number) => pad + (lon - minLon) * cos * s
    const py = (lat: number) => pad + (maxLat - lat) * s   // север сверху

    const ringPath = (ring: [number, number][]) =>
      'M' + ring.map(([x, y]) => `${px(x).toFixed(1)} ${py(y).toFixed(1)}`).join('L') + 'Z'

    const fs: Feat[] = []
    for (const f of raw.features as { properties: { region: string }; geometry: Geom }[]) {
      const g = f.geometry
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
      const d = polys.map((poly) => poly.map(ringPath).join('')).join('')
      if (!d) continue
      let big: [number, number][] = []
      for (const poly of polys) if (poly[0] && poly[0].length > big.length) big = poly[0]
      let sx = 0, sy = 0, minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9
      for (const [lo, la] of big) {
        const X = px(lo), Y = py(la)
        sx += X; sy += Y
        minx = Math.min(minx, X); maxx = Math.max(maxx, X)
        miny = Math.min(miny, Y); maxy = Math.max(maxy, Y)
      }
      const n = big.length || 1
      fs.push({
        region: f.properties.region, d,
        cx: sx / n, cy: sy / n,
        area: (maxx - minx) * (maxy - miny),
      })
    }
    return { feats: fs, vh: vhCalc }
  }, [raw])

  // агрегаты по региону из текущей выборки
  const agg = useMemo(() => {
    const by: Record<string, Agg> = {}
    for (const r of rows) {
      if (!r.rg) continue
      const a = (by[r.rg] ||= { sum: 0, count: 0, drops: [], single: 0 })
      a.count++
      if (r.p != null) a.sum += r.p
      if (r.dp != null) a.drops.push(r.dp)
      if (r.mt === 'Ед. поставщик') a.single++
    }
    return by
  }, [rows])

  const metric = useCallback((a: Agg | undefined): number | null => {
    if (!a || !a.count) return null
    if (mode === 'money') return a.sum
    if (mode === 'drop') return a.drops.length >= 3 ? median(a.drops) : null
    return a.count ? 1 - a.single / a.count : null
  }, [mode])

  // Нормировка интенсивности заливки:
  //  • деньги распределены крайне неравно (Москва vs глубинка) — по логарифму цвет сливается,
  //    поэтому берём ПЕРЦЕНТИЛЬНЫЙ РАНГ: топ-регион всегда яркий, аутсайдер тёмный, контраст ровный;
  //  • снижение и открытость — линейно (важна абсолютная величина «спокойно ↔ жёстко»).
  const { norm, hi } = useMemo(() => {
    const vals: number[] = []
    for (const r of feats) {
      const v = metric(agg[r.region])
      if (v != null) vals.push(v)
    }
    const max = Math.max(...vals, mode === 'ease' ? 1 : 0.0001)
    const sorted = [...vals].sort((a, b) => a - b)
    const rank = (v: number) => {
      if (!sorted.length) return 0
      let lo = 0, hi2 = sorted.length
      while (lo < hi2) { const m = (lo + hi2) >> 1; if (sorted[m] < v) lo = m + 1; else hi2 = m }
      return lo / Math.max(1, sorted.length - 1)
    }
    const norm = (v: number) => {
      if (mode === 'money') return rank(v)
      if (mode === 'drop') return Math.min(1, v / 40)   // 40% снижения = «жёстко»
      return v                                          // ease уже 0..1
    }
    return { norm, hi: max }
  }, [feats, agg, mode, metric])

  const fill = (region: string) => {
    const v = metric(agg[region])
    if (v == null) return 'rgba(255,255,255,0.03)' // нет данных
    const [r, g, b] = MODES.find((m) => m.k === mode)!.hue
    const t = Math.max(0.06, Math.min(1, norm(v)))
    return `rgba(${r},${g},${b},${0.21 + t * 0.76})`
  }

  const cur = MODES.find((m) => m.k === mode)!
  const withData = feats.filter((f) => metric(agg[f.region]) != null).length

  // подписи: крупнейшие по площади регионы с данными — чтобы имя влезло и читалось
  const labels = useMemo(() => {
    return feats
      .filter((f) => metric(agg[f.region]) != null && f.area > 1400)
      .sort((a, b) => b.area - a.area)
      .slice(0, 11)
  }, [feats, agg, metric])

  const tipFor = (region: string) => {
    const a = agg[region]
    const md = a?.drops.length ? median(a.drops) : null
    return (
      <>
        <div className="h">{region}</div>
        {a?.count ? (
          <>
            <div className="r"><b>{num(a.count)}</b> закупок</div>
            <div className="r">объём <b>{moneyR(a.sum)}</b></div>
            {md != null && <div className="r">снижение цены <b>{pct(md, 1)}</b> <span style={{ color: 'var(--dim)' }}>(n={a.drops.length})</span></div>}
            <div className="r">открытость <b>{pct((1 - a.single / a.count) * 100)}</b></div>
          </>
        ) : (
          <div className="r" style={{ color: 'var(--dim)' }}>под фильтром данных нет</div>
        )}
      </>
    )
  }

  const ranked = useMemo(() => Object.entries(agg)
    .map(([name, values]) => ({ name, value: metric(values) }))
    .filter((r): r is { name: string; value: number } => r.value != null)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ru'))
    .slice(0, 5), [agg, metric])
  const valueLabel = (value: number) => mode === 'money' ? moneyR(value) : pct(mode === 'ease' ? value * 100 : value, 1)

  return (
    <section className="atlas-panel" id="atlas" tabIndex={-1} aria-labelledby="atlas-title">
      <div className="atlas-head">
        <div><h2 id="atlas-title">Карта регионов</h2><p>{cur.how}</p></div>
        <div className="seg" role="group" aria-label="Показатель карты">
          {MODES.map((m) => (
            <button key={m.k} aria-pressed={mode === m.k} className={mode === m.k ? 'on' : ''} onClick={() => setMode(m.k)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="atlas-body">
        <div className="map-plate">
          {!feats.length && <p className="how" style={{ padding: '80px 0', textAlign: 'center' }}>Загрузка карты…</p>}

          <svg aria-label="Карта субъектов России" viewBox={`0 0 ${W} ${vh}`} width="100%" style={{ display: feats.length ? 'block' : 'none' }}
               onMouseLeave={() => tip.hide()}>
            {feats.map((f, i) => {
              const dim = selected && selected !== f.region
              const active = selected === f.region
              return (
                <motion.path
                  key={f.region}
                  d={f.d}
                  fill={fill(f.region)}
                  stroke={active ? 'var(--amber)' : 'rgba(12,17,28,0.9)'}
                  strokeWidth={active ? 1.6 : 0.5}
                  style={{ cursor: 'pointer' }}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: dim ? 0.35 : 1 }}
                  transition={reduce ? { duration: 0 } : { duration: 0.4, delay: Math.min(i * 0.004, 0.5) }}
                  onClick={() => onSelect(f.region)}
                  onMouseMove={(e) => tip.show(e.clientX, e.clientY, tipFor(f.region))}
                />
              )
            })}
            {/* подписи крупнейших регионов */}
            {labels.map((f) => (
              <text key={'lb' + f.region} x={f.cx} y={f.cy} className="map-label"
                    textAnchor="middle" dominantBaseline="middle"
                    opacity={selected && selected !== f.region ? 0.25 : 1}>
                {shortReg(f.region)}
              </text>
            ))}
          </svg>

          {feats.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
              {/* легенда-градиент */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="axis-txt" style={{ color: 'var(--dim)' }}>
                  {mode === 'money' ? 'Меньший объём' : '0%'}
                </span>
                <div style={{
                  width: 140, height: 9, borderRadius: 5,
                  background: `linear-gradient(90deg, rgba(${cur.hue[0]},${cur.hue[1]},${cur.hue[2]},0.12), rgba(${cur.hue[0]},${cur.hue[1]},${cur.hue[2]},0.9))`,
                }} />
                <span className="axis-txt" style={{ color: 'var(--dim)' }}>
                  {mode === 'money' ? money(hi) + ' ₽' : mode === 'drop' ? '40% и выше' : '100%'}
                </span>
              </div>
              <span className="axis-txt" style={{ color: 'var(--dim)' }}>
                Регионов с данными: {withData}
              </span>
            </div>
          )}
        </div>
        <section className="region-ranking" aria-label="Рейтинг регионов">
          <h3>{mode === 'money' ? 'Лидеры по бюджету' : mode === 'drop' ? 'Наибольшее снижение' : 'Открытые процедуры'}</h3>
          {ranked.length ? <ol>{ranked.map((item, i) => (
            <li key={item.name}>
              <button onClick={() => onSelect(item.name)} aria-pressed={selected === item.name}>
                <span className="rank-pos" aria-hidden="true">{i + 1}</span>
                <span className="rank-name">{item.name}</span><strong>{valueLabel(item.value)}</strong>
              </button>
            </li>
          ))}</ol> : <p>Для текущих фильтров нет наблюдений.</p>}
        </section>
      </div>
    </section>
  )
}
