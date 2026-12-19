import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS, STORAGE_KEY, addDays, dayNum, dayShort, entryMinutes, estimatePay,
  fmtDate, fmtDecimal, fmtEuro, fmtHours, fmtWeek, isValidTime, isoWeek, monthName,
  sampleData, sortEntries, summarizeMonth, summarizeWeek, toCSV, today, uid, weekDays,
  weekReport, weekStart,
} from '../../shared/core'
import type { Data, Entry, Settings } from '../../shared/core'

type Tab = 'semaine' | 'mois' | 'reglages'
type Draft = Omit<Entry, 'pause'> & { pause: string }

function load(): Data {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const d = JSON.parse(raw) as Data
      return { entries: d.entries ?? [], settings: { ...DEFAULT_SETTINGS, ...d.settings } }
    }
  } catch { /* stockage indisponible */ }
  return sampleData()
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'semaine', label: 'Semaine', icon: 'M4 6h16M4 12h16M4 18h10' },
  { id: 'mois', label: 'Mois', icon: 'M5 20V10M12 20V4M19 20v-7' },
  { id: 'reglages', label: 'Réglages', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12h2M3 12h2M12 3v2M12 19v2' },
]

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

export default function App() {
  const [data, setData] = useState<Data>(load)
  const [tab, setTab] = useState<Tab>(() => (['semaine', 'mois', 'reglages'].includes(location.hash.slice(1)) ? location.hash.slice(1) as Tab : 'semaine'))
  const [monday, setMonday] = useState(() => weekStart(today()))
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: Data } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)) } catch { /* ignore */ }
  }, [data])

  useEffect(() => {
    const on = () => { const h = location.hash.slice(1); if (h === 'semaine' || h === 'mois' || h === 'reglages') setTab(h) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', '#' + t) }

  const notify = (text: string, undo?: Data) => {
    clearTimeout(timer.current)
    setToast({ text, undo })
    timer.current = window.setTimeout(() => setToast(null), 5000)
  }

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); notify(`${what} copié dans le presse-papiers`) }
    catch { notify('Copie impossible sur ce navigateur') }
  }

  const s = data.settings
  const missions = useMemo(() => [...new Set(data.entries.map(e => e.mission).filter(Boolean))], [data.entries])

  const openNew = (date: string) => {
    const last = sortEntries(data.entries).at(-1)
    setDraft({ id: '', date, start: last?.start ?? '08:00', end: last?.end ?? '17:00', pause: String(last?.pause ?? 60), mission: last?.mission ?? '', note: '' })
  }

  const save = (d: Draft) => {
    const e: Entry = { ...d, pause: Math.max(0, parseInt(d.pause) || 0), id: d.id || uid() }
    setData(p => ({ ...p, entries: d.id ? p.entries.map(x => (x.id === d.id ? e : x)) : [...p.entries, e] }))
    setDraft(null)
    notify(d.id ? 'Saisie modifiée' : `${fmtHours(entryMinutes(e))} ajoutées le ${fmtDate(e.date)}`)
  }

  const remove = (id: string) => {
    const before = data
    setData(p => ({ ...p, entries: p.entries.filter(x => x.id !== id) }))
    setDraft(null)
    notify('Saisie supprimée', before)
  }

  const setSettings = (patch: Partial<Settings>) => setData(p => ({ ...p, settings: { ...p.settings, ...patch } }))

  return (
    <div className="app">
      <nav className="nav" aria-label="Sections">
        <div className="brand">
          <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><rect width="64" height="64" rx="14" fill="var(--green)" /><circle cx="32" cy="32" r="19" fill="var(--pink)" /><path d="M32 20v13l9 6" stroke="#04140d" strokeWidth="5" strokeLinecap="round" fill="none" /></svg>
          <span>Mes heures<br />d'intérim</span>
        </div>
        {TABS.map(t => (
          <button key={t.id} id={'tab-' + t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon d={t.icon} /><span>{t.label}</span>
          </button>
        ))}
      </nav>

      <main>
        {tab === 'semaine' && (
          <Week data={data} monday={monday} setMonday={setMonday} onAdd={openNew}
            onEdit={e => setDraft({ ...e, pause: String(e.pause), note: e.note ?? '' })}
            onCopy={() => copy(weekReport(data.entries, monday, s), 'Relevé')} />
        )}
        {tab === 'mois' && (
          <Month data={data} month={month} setMonth={setMonth}
            onCopy={() => copy(toCSV(data.entries.filter(e => e.date.startsWith(`${month.y}-${String(month.m + 1).padStart(2, '0')}`))), 'Tableau CSV')}
            openWeek={m => { setMonday(m); go('semaine') }} />
        )}
        {tab === 'reglages' && (
          <SettingsView s={s} set={setSettings} count={data.entries.length}
            onExport={() => copy(JSON.stringify(data, null, 1), 'Sauvegarde')}
            onImport={txt => {
              try {
                const d = JSON.parse(txt) as Data
                if (!Array.isArray(d.entries)) throw new Error()
                const before = data
                setData({ entries: d.entries, settings: { ...DEFAULT_SETTINGS, ...d.settings } })
                notify(`${d.entries.length} saisies importées`, before)
              } catch { notify('Fichier de sauvegarde invalide') }
            }}
            onClear={() => { const before = data; setData({ entries: [], settings: data.settings }); notify('Toutes les saisies ont été effacées', before) }}
            onSample={() => { const before = data; setData(sampleData()); notify('Exemple rechargé', before) }} />
        )}
      </main>

      {tab === 'semaine' && (
        <button className="fab" id="add" onClick={() => openNew(monday <= today() && today() <= addDays(monday, 6) ? today() : monday)} aria-label="Ajouter des heures">
          <Icon d="M12 5v14M5 12h14" /><span>Ajouter</span>
        </button>
      )}

      {draft && <EntrySheet draft={draft} missions={missions} onClose={() => setDraft(null)} onSave={save} onDelete={remove} />}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { setData(toast.undo!); setToast(null) }}>Annuler</button>}
        </div>
      )}
    </div>
  )
}

/* ---------------- Semaine ---------------- */
function Week({ data, monday, setMonday, onAdd, onEdit, onCopy }: {
  data: Data; monday: string; setMonday: (m: string) => void
  onAdd: (d: string) => void; onEdit: (e: Entry) => void; onCopy: () => void
}) {
  const s = data.settings
  const w = summarizeWeek(data.entries, monday, s)
  const pay = estimatePay(w.gross, s)
  const th = s.threshold * 60
  const scale = Math.max(w.total, th + 8 * 60)
  const t = today()

  return (
    <>
      <header className="top">
        <div className="pager">
          <button aria-label="Semaine précédente" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
          <div>
            <h1>Semaine {isoWeek(monday)}</h1>
            <p>{fmtWeek(monday)}</p>
          </div>
          <button aria-label="Semaine suivante" onClick={() => setMonday(addDays(monday, 7))}>›</button>
        </div>
        {monday !== weekStart(t) && <button className="chip" onClick={() => setMonday(weekStart(t))}>Cette semaine</button>}
      </header>

      <div className="cols">
        <section className="hero" aria-label="Total de la semaine">
          <div className="big">{fmtHours(w.total)}</div>
          <p className="sub">travaillées sur {w.days} jour{w.days > 1 ? 's' : ''} · {fmtDecimal(w.total)} h</p>
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${(Math.min(w.total, th) / scale) * 100}%` }} />
            <i className="ot" style={{ width: `${(Math.max(w.total - th, 0) / scale) * 100}%` }} />
            <b style={{ left: `${(th / scale) * 100}%` }}><span>{s.threshold}h</span></b>
          </div>
          <dl className="figs">
            <div><dt>Normales</dt><dd>{fmtHours(w.normal)}</dd></div>
            <div><dt>Sup. 25 %</dt><dd>{fmtHours(w.ot25)}</dd></div>
            <div><dt>Sup. 50 %</dt><dd>{fmtHours(w.ot50)}</dd></div>
            <div><dt>Brut estimé*</dt><dd>{fmtEuro(pay.total)}</dd></div>
          </dl>
          <button className="ghost" id="copy-week" onClick={onCopy}>Copier le relevé pour l'agence</button>
        </section>

        <section className="days" aria-label="Jours de la semaine">
          {weekDays(monday).map(d => {
            const list = sortEntries(data.entries.filter(e => e.date === d))
            const tot = list.reduce((a, e) => a + entryMinutes(e), 0)
            return (
              <article key={d} className={'day' + (d === t ? ' today' : '') + (list.length ? '' : ' empty')}>
                <div className="date"><span>{dayShort(d)}</span><strong>{dayNum(d)}</strong></div>
                <div className="items">
                  {list.map(e => (
                    <button key={e.id} className="item" onClick={() => onEdit(e)}>
                      <span className="time">{e.start} – {e.end}</span>
                      <span className="mis">{e.mission || 'Sans mission'}{e.pause ? ` · pause ${e.pause} min` : ''}</span>
                    </button>
                  ))}
                  {!list.length && <span className="rest">{d > t ? '—' : 'Repos'}</span>}
                </div>
                <div className="dtot">{tot ? fmtHours(tot) : ''}</div>
                <button className="plus" aria-label={`Ajouter des heures le ${fmtDate(d)}`} onClick={() => onAdd(d)}>+</button>
              </article>
            )
          })}
        </section>
      </div>
      <p className="fine">* Estimation brute : taux {fmtEuro(s.rate)}/h, majorations 25 % puis 50 % au-delà de {s.threshold}h, IFM {s.ifm} % et congés payés {s.iccp} %. À vérifier sur votre fiche de paie.</p>
    </>
  )
}

/* ---------------- Mois ---------------- */
function Month({ data, month, setMonth, onCopy, openWeek }: {
  data: Data; month: { y: number; m: number }; setMonth: (m: { y: number; m: number }) => void
  onCopy: () => void; openWeek: (monday: string) => void
}) {
  const s = data.settings
  const sum = summarizeMonth(data.entries, month.y, month.m, s)
  const shift = (n: number) => { const d = new Date(month.y, month.m + n, 1); setMonth({ y: d.getFullYear(), m: d.getMonth() }) }
  const max = Math.max(s.threshold * 60 + 8 * 60, ...sum.weeks.map(w => w.total))
  const th = s.threshold * 60

  return (
    <>
      <header className="top">
        <div className="pager">
          <button aria-label="Mois précédent" onClick={() => shift(-1)}>‹</button>
          <div>
            <h1>{monthName(month.m)[0].toUpperCase() + monthName(month.m).slice(1)} {month.y}</h1>
            <p>{sum.days} jour{sum.days > 1 ? 's' : ''} travaillé{sum.days > 1 ? 's' : ''}</p>
          </div>
          <button aria-label="Mois suivant" onClick={() => shift(1)}>›</button>
        </div>
      </header>

      <div className="cols">
        <section className="hero">
          <div className="big">{fmtHours(Math.round(sum.total))}</div>
          <p className="sub">dont {fmtHours(Math.round(sum.ot))} d'heures supplémentaires</p>
          <dl className="pay">
            <div><dt>Heures + majorations</dt><dd>{fmtEuro(sum.pay.base)}</dd></div>
            <div><dt>Fin de mission ({s.ifm} %)</dt><dd>{fmtEuro(sum.pay.ifm)}</dd></div>
            <div><dt>Congés payés ({s.iccp} %)</dt><dd>{fmtEuro(sum.pay.iccp)}</dd></div>
            <div className="tot"><dt>Brut estimé</dt><dd>{fmtEuro(sum.pay.total)}</dd></div>
          </dl>
          <button className="ghost" id="copy-csv" onClick={onCopy}>Copier le tableau (CSV)</button>
        </section>

        <section className="panel">
          <h2>Par semaine</h2>
          {!sum.weeks.length && <p className="emptyst">Aucune heure saisie ce mois-ci.</p>}
          <ul className="bars">
            {sum.weeks.map(w => (
              <li key={w.monday}>
                <button onClick={() => openWeek(w.monday)}>
                  <span className="lbl">S{isoWeek(w.monday)} <small>{fmtWeek(w.monday).split(' ').slice(0, 3).join(' ')}</small></span>
                  <span className="track">
                    <i style={{ width: `${(Math.min(w.total, th) / max) * 100}%` }} />
                    <i className="ot" style={{ width: `${(Math.max(w.total - th, 0) / max) * 100}%` }} />
                  </span>
                  <span className="val">{fmtHours(w.total)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="fine">Rose : heures au-delà de {s.threshold}h. Les semaines à cheval sur deux mois sont réparties au prorata des jours.</p>
        </section>
      </div>
    </>
  )
}

/* ---------------- Réglages ---------------- */
function SettingsView({ s, set, count, onExport, onImport, onClear, onSample }: {
  s: Settings; set: (p: Partial<Settings>) => void; count: number
  onExport: () => void; onImport: (txt: string) => void; onClear: () => void; onSample: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [imp, setImp] = useState('')
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value.replace(',', '.'))
    if (!Number.isNaN(v)) set({ [k]: v } as Partial<Settings>)
  }
  return (
    <>
      <header className="top"><div className="pager"><div><h1>Réglages</h1><p>{count} saisie{count > 1 ? 's' : ''} enregistrée{count > 1 ? 's' : ''} sur cet appareil</p></div></div></header>
      <div className="cols">
        <section className="panel form">
          <h2>Ma paie</h2>
          <label>Agence d'intérim<input id="agency" value={s.agency} onChange={e => set({ agency: e.target.value })} placeholder="Nom de l'agence" /></label>
          <label>Taux horaire brut (€)<input id="rate" type="number" inputMode="decimal" step="0.01" min="0" defaultValue={s.rate} onChange={num('rate')} /></label>
          <label>Durée hebdo avant heures sup. (h)<input id="threshold" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.threshold} onChange={num('threshold')} /></label>
          <div className="row2">
            <label>IFM (%)<input id="ifm" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.ifm} onChange={num('ifm')} /></label>
            <label>Congés payés (%)<input id="iccp" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.iccp} onChange={num('iccp')} /></label>
          </div>
        </section>
        <section className="panel form">
          <h2>Mes données</h2>
          <button className="ghost dark" onClick={onExport}>Copier une sauvegarde (JSON)</button>
          <label>Restaurer une sauvegarde<textarea id="import" rows={3} value={imp} onChange={e => setImp(e.target.value)} placeholder="Collez ici une sauvegarde JSON" /></label>
          <button className="ghost dark" disabled={!imp.trim()} onClick={() => { onImport(imp); setImp('') }}>Restaurer</button>
          <button className="ghost dark" onClick={onSample}>Recharger l'exemple</button>
          {!confirm
            ? <button className="danger" onClick={() => setConfirm(true)}>Effacer toutes les saisies</button>
            : <div className="confirm"><span>Effacer {count} saisies ?</span><button className="danger" onClick={() => { onClear(); setConfirm(false) }}>Oui, effacer</button><button className="ghost dark" onClick={() => setConfirm(false)}>Non</button></div>}
        </section>
      </div>
    </>
  )
}

/* ---------------- Saisie ---------------- */
function EntrySheet({ draft, missions, onClose, onSave, onDelete }: {
  draft: Draft; missions: string[]; onClose: () => void; onSave: (d: Draft) => void; onDelete: (id: string) => void
}) {
  const [d, setD] = useState(draft)
  const ok = isValidTime(d.start) && isValidTime(d.end) && !!d.date
  const mins = ok ? entryMinutes({ start: d.start, end: d.end, pause: parseInt(d.pause) || 0 }) : 0
  const f = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value })
  const PRESETS: [string, string, string][] = [['Journée', '08:00', '17:00'], ['Matin', '05:00', '13:00'], ['Après-midi', '13:00', '21:00'], ['Nuit', '21:00', '05:00']]

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])

  return (
    <div className="scrim" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label="Saisie des heures" onClick={e => e.stopPropagation()}
        onSubmit={e => { e.preventDefault(); if (ok) onSave(d) }}>
        <div className="sheethead">
          <h2>{draft.id ? 'Modifier' : 'Ajouter'} des heures</h2>
          <button type="button" className="x" aria-label="Fermer" onClick={onClose}>×</button>
        </div>
        <label>Date<input id="f-date" type="date" required value={d.date} onChange={f('date')} /></label>
        <div className="presets">
          {PRESETS.map(([n, a, b]) => <button type="button" key={n} className={d.start === a && d.end === b ? 'on' : ''} onClick={() => setD({ ...d, start: a, end: b })}>{n}</button>)}
        </div>
        <div className="row2">
          <label>Début<input id="f-start" type="time" required value={d.start} onChange={f('start')} /></label>
          <label>Fin<input id="f-end" type="time" required value={d.end} onChange={f('end')} /></label>
        </div>
        <label>Pause (minutes)<input id="f-pause" type="number" inputMode="numeric" min="0" step="5" value={d.pause} onChange={f('pause')} /></label>
        <label>Mission / entreprise<input id="f-mission" list="missions" value={d.mission} onChange={f('mission')} placeholder="Ex. Logistique Nord" /></label>
        <datalist id="missions">{missions.map(m => <option key={m} value={m} />)}</datalist>
        <label>Note<textarea id="f-note" rows={2} value={d.note ?? ''} onChange={f('note')} placeholder="Facultatif" /></label>
        <div className="sum">
          <span>Durée</span><strong>{fmtHours(mins)}</strong>
          {ok && d.end <= d.start && <small>fin le lendemain</small>}
        </div>
        <div className="actions">
          {draft.id && <button type="button" className="danger" onClick={() => onDelete(draft.id)}>Supprimer</button>}
          <button type="submit" className="primary" disabled={!ok}>Enregistrer</button>
        </div>
      </form>
    </div>
  )
}
