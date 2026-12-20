import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS, STORAGE_KEY, addDays, dayLong, emptyData, entryMinutes, entryOf, estimatePay,
  fmtDecimal, fmtEuro, fmtHours, fmtShort, fmtWeek, fmtWeekLong, isoWeek, mailtoUrl, monthName,
  parseStored, setDay, summarizeMonth, summarizeWeek, toCSV, today, weekDays, weekReport, weekStart,
} from '../../shared/core'
import type { Data, Entry, Settings } from '../../shared/core'

const SCALE = 48 // h affichées sur la barre

function load(): Data {
  try { return parseStored(localStorage.getItem(STORAGE_KEY)) }
  catch { return emptyData() }
}

export default function App() {
  const [data, setData] = useState<Data>(load)
  const [monday, setMonday] = useState(() => weekStart(today()))
  const [status, setStatus] = useState('Prêt. Tes heures sont enregistrées automatiquement sur cet appareil.')
  const first = useRef(true)

  useEffect(() => {
    if (first.current) { first.current = false; return }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); setStatus('Enregistré ✓') }
    catch { setStatus('Pas enregistré : le stockage de ce navigateur est indisponible.') }
  }, [data])

  const s = data.settings
  const w = summarizeWeek(data.entries, monday, s)
  const pay = estimatePay(w.gross, s)
  const th = s.threshold * 60
  const missions = useMemo(() => [...new Set(data.entries.map(e => e.mission).filter(Boolean))], [data.entries])
  const t = today()

  const editDay = (date: string, patch: Partial<Entry> | null) => setData(p => ({ ...p, entries: setDay(p.entries, date, patch) }))
  const setSettings = (patch: Partial<Settings>) => setData(p => ({ ...p, settings: { ...p.settings, ...patch } }))

  const sub = [
    `${w.days} ${w.days > 1 ? 'jours travaillés' : 'jour travaillé'}`,
    w.total > th ? `${fmtHours(w.total - th)} au-delà de ${s.threshold} h` : '',
    w.total ? `≈ ${fmtEuro(pay.total)} brut` : '',
  ].filter(Boolean).join(' · ')

  return (
    <>
      <header>
        <div className="wrap">
          <h1>Mes heures d'intérim</h1>
          <p className="soft">Note tes horaires chaque jour, envoie le relevé le vendredi.</p>
          <div className="nav">
            <button id="prev" aria-label="Semaine précédente" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
            <div className="lab">
              Semaine {isoWeek(monday)}
              <small>{fmtWeekLong(monday)}</small>
            </div>
            <button id="next" aria-label="Semaine suivante" onClick={() => setMonday(addDays(monday, 7))}>›</button>
          </div>
          {monday !== weekStart(t) && <button className="link" onClick={() => setMonday(weekStart(t))}>Revenir à cette semaine</button>}
          <div className="big"><b>{fmtHours(w.total)}</b><span>{sub}</span></div>
          <div className="bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (w.total / (SCALE * 60)) * 100)}%` }} />
            <em style={{ left: `${(s.threshold / SCALE) * 100}%` }} />
          </div>
          <div className="legend">
            <span>0 h</span>
            <span className="th" style={{ left: `${(s.threshold / SCALE) * 100}%` }}>{s.threshold} h</span>
            <span>{SCALE} h</span>
          </div>
          <div id="status" role="status">{status}</div>
        </div>
      </header>

      <main className="wrap">
        <div id="days">
          {weekDays(monday).map((d, i) => (
            <DayCard key={d} date={d} entry={entryOf(data.entries, d)} today={d === t} first={i === 0}
              placeholder={s.mission || 'Ex. entrepôt, client…'}
              onChange={p => editDay(d, p)}
              onCopy={() => {
                const prev = entryOf(data.entries, addDays(d, -1))
                if (!prev || !entryMinutes(prev)) { setStatus('Rien à copier pour la veille.'); return }
                editDay(d, { start: prev.start, end: prev.end, pause: prev.pause, mission: prev.mission })
              }}
              onClear={() => editDay(d, null)} />
          ))}
        </div>
        <datalist id="missions">{missions.map(m => <option key={m} value={m} />)}</datalist>
      </main>

      <Send data={data} monday={monday} />
      <Month data={data} openWeek={m => { setMonday(m); scrollTo({ top: 0, behavior: 'smooth' }) }} />
      <SettingsSection s={s} set={setSettings} data={data} replace={d => setData(d)} setStatus={setStatus} />
    </>
  )
}

/* ---------- Carte d'un jour ---------- */
function DayCard({ date, entry, today, first, placeholder, onChange, onCopy, onClear }: {
  date: string; entry?: Entry; today: boolean; first: boolean; placeholder: string
  onChange: (p: Partial<Entry>) => void; onCopy: () => void; onClear: () => void
}) {
  const m = entry ? entryMinutes(entry) : 0
  const night = !!m && entry!.end <= entry!.start
  return (
    <div className={'day' + (today ? ' today' : '')}>
      <div className="dh">
        <h2>{dayLong(date)}<small>{fmtShort(date)}</small></h2>
        <span className={'dt' + (m ? '' : ' zero')}>{m ? fmtHours(m) : '—'}</span>
      </div>
      <div className="g">
        <label>Début<input type="time" id={`${date}-start`} value={entry?.start ?? ''} onChange={e => onChange({ start: e.target.value })} /></label>
        <label>Fin<input type="time" id={`${date}-end`} value={entry?.end ?? ''} onChange={e => onChange({ end: e.target.value })} /></label>
        <label>Pause (min)<input type="number" inputMode="numeric" min="0" step="5" id={`${date}-pause`} placeholder="0"
          value={entry?.pause ? String(entry.pause) : ''} onChange={e => onChange({ pause: Math.max(0, parseInt(e.target.value) || 0) })} /></label>
      </div>
      {night && <p className="hint">Fin le lendemain (poste de nuit)</p>}
      <div className="m">
        <label>Mission / lieu<input id={`${date}-mission`} list="missions" placeholder={placeholder}
          value={entry?.mission ?? ''} onChange={e => onChange({ mission: e.target.value })} /></label>
      </div>
      <div className="acts">
        {!first && <button onClick={onCopy}>Même horaire que la veille</button>}
        <button onClick={onClear}>Repos / effacer</button>
      </div>
    </div>
  )
}

/* ---------- Envoyer la semaine ---------- */
function Send({ data, monday }: { data: Data; monday: string }) {
  const s = data.settings
  const txt = weekReport(data.entries, monday, s)
  const [label, setLabel] = useState('Copier le relevé')
  const pre = useRef<HTMLPreElement>(null)
  const copy = async () => {
    try { await navigator.clipboard.writeText(txt); setLabel('Copié ✓') }
    catch {
      const r = document.createRange(); r.selectNodeContents(pre.current!)
      const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r)
      setLabel('Texte sélectionné, copie-le')
    }
    setTimeout(() => setLabel('Copier le relevé'), 2500)
  }
  return (
    <section className="send">
      <div className="wrap">
        <h2>Envoyer la semaine</h2>
        <p>Le relevé se met à jour tout seul. Copie-le ou ouvre-le dans ton appli mail.</p>
        <pre ref={pre}>{txt}</pre>
        <div className="row">
          <button id="copy" onClick={copy}>{label}</button>
          <a id="mail" className="btn alt" href={mailtoUrl(data.entries, monday, s)}>Envoyer par e-mail</a>
        </div>
        <p className="note">
          {s.email
            ? `Destinataire : ${s.email}. Si l'appli mail ne s'ouvre pas, copie le relevé et colle-le dans un e-mail.`
            : "Ajoute l'e-mail de ton agence dans « Mes infos » ci-dessous pour le pré-remplir."}
        </p>
      </div>
    </section>
  )
}

/* ---------- Ce mois-ci ---------- */
function Month({ data, openWeek }: { data: Data; openWeek: (m: string) => void }) {
  const [mo, setMo] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [copied, setCopied] = useState(false)
  const s = data.settings
  const sum = summarizeMonth(data.entries, mo.y, mo.m, s)
  const shift = (n: number) => { const d = new Date(mo.y, mo.m + n, 1); setMo({ y: d.getFullYear(), m: d.getMonth() }) }
  const th = s.threshold * 60
  const max = Math.max(SCALE * 60, ...sum.weeks.map(w => w.total))
  const name = monthName(mo.m)
  const prefix = `${mo.y}-${String(mo.m + 1).padStart(2, '0')}`
  const copyCsv = async () => {
    try { await navigator.clipboard.writeText(toCSV(data.entries.filter(e => e.date.startsWith(prefix) && entryMinutes(e)))); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { /* refus */ }
  }
  const rows: [string, number][] = [['Heures + majorations', sum.pay.base], [`Fin de mission (${s.ifm} %)`, sum.pay.ifm], [`Congés payés (${s.iccp} %)`, sum.pay.iccp]]

  return (
    <section className="month">
      <div className="wrap">
        <h2>Ce mois-ci</h2>
        <div className="nav">
          <button aria-label="Mois précédent" onClick={() => shift(-1)}>‹</button>
          <div className="lab">{name[0].toUpperCase() + name.slice(1)} {mo.y}<small>{sum.days} {sum.days > 1 ? 'jours travaillés' : 'jour travaillé'}</small></div>
          <button aria-label="Mois suivant" onClick={() => shift(1)}>›</button>
        </div>
        <div className="mgrid">
          <div>
            <div className="big"><b>{fmtHours(Math.round(sum.total))}</b><span>{sum.ot ? `dont ${fmtHours(Math.round(sum.ot))} d'heures sup.` : 'ce mois-ci'} · {fmtDecimal(sum.total)} h</span></div>
            <dl className="pay">
              {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{fmtEuro(v)}</dd></div>)}
              <div className="tot"><dt>Brut estimé</dt><dd>{fmtEuro(sum.pay.total)}</dd></div>
            </dl>
            <p className="note">Estimation : taux {fmtEuro(s.rate)}/h, +25 % puis +50 % au-delà de {s.threshold} h + 8 h. Seule ta fiche de paie fait foi.</p>
          </div>
          <div>
            <h3>Par semaine</h3>
            {!sum.weeks.length && <p className="soft">Aucune heure saisie ce mois-ci.</p>}
            <ul className="bars">
              {sum.weeks.map(w => (
                <li key={w.monday}>
                  <button onClick={() => openWeek(w.monday)}>
                    <span className="lbl">S{isoWeek(w.monday)}<small>{fmtWeek(w.monday).split(' ').slice(0, 3).join(' ')}</small></span>
                    <span className="track">
                      <i style={{ width: `${(Math.min(w.total, th) / max) * 100}%` }} />
                      <i className="ot" style={{ width: `${(Math.max(w.total - th, 0) / max) * 100}%` }} />
                    </span>
                    <span className="val">{fmtHours(w.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {!!sum.weeks.length && <button className="ghost" onClick={copyCsv}>{copied ? 'Copié ✓' : 'Copier le tableau du mois (CSV)'}</button>}
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------- Mes infos / réglages ---------- */
function SettingsSection({ s, set, data, replace, setStatus }: {
  s: Settings; set: (p: Partial<Settings>) => void; data: Data; replace: (d: Data) => void; setStatus: (t: string) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [imp, setImp] = useState('')
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value.replace(',', '.'))
    if (!Number.isNaN(v)) set({ [k]: v } as Partial<Settings>)
  }
  const txt = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value } as Partial<Settings>)
  const count = data.entries.filter(e => entryMinutes(e)).length

  return (
    <section className="set">
      <div className="wrap">
        <details id="setbox">
          <summary>Mes infos (nom, agence, mission)</summary>
          <div className="f">
            <label>Ton nom<input id="s-name" autoComplete="name" placeholder="Prénom Nom" value={s.name} onChange={txt('name')} /></label>
            <label>Agence d'intérim<input id="s-agency" placeholder="Nom de l'agence" value={s.agency} onChange={txt('agency')} /></label>
            <label>E-mail de l'agence<input id="s-email" type="email" inputMode="email" placeholder="agence@exemple.fr" value={s.email} onChange={txt('email')} /></label>
            <label>Mission / entreprise utilisatrice par défaut<input id="s-mission" placeholder="Ex. entrepôt, client…" value={s.mission} onChange={txt('mission')} /></label>
          </div>
        </details>
        <details id="paybox">
          <summary>Ma paie (taux, heures sup.)</summary>
          <div className="f two">
            <label>Taux horaire brut (€)<input id="s-rate" type="number" inputMode="decimal" step="0.01" min="0" defaultValue={s.rate} onChange={num('rate')} /></label>
            <label>Heures sup. au-delà de (h/sem.)<input id="s-threshold" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.threshold} onChange={num('threshold')} /></label>
            <label>Fin de mission – IFM (%)<input id="s-ifm" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.ifm} onChange={num('ifm')} /></label>
            <label>Congés payés (%)<input id="s-iccp" type="number" inputMode="decimal" step="0.5" min="0" defaultValue={s.iccp} onChange={num('iccp')} /></label>
          </div>
        </details>
        <details id="databox">
          <summary>Mes données ({count} {count > 1 ? 'jours saisis' : 'jour saisi'})</summary>
          <div className="f">
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(JSON.stringify(data)); setStatus('Sauvegarde copiée ✓') } catch { setStatus('Copie impossible sur ce navigateur.') }
            }}>Copier une sauvegarde</button>
            <label>Restaurer une sauvegarde<textarea id="import" rows={3} value={imp} onChange={e => setImp(e.target.value)} placeholder="Colle ici une sauvegarde" /></label>
            <button disabled={!imp.trim()} onClick={() => {
              try {
                const d = JSON.parse(imp) as Data
                if (!Array.isArray(d.entries)) throw new Error()
                replace({ entries: d.entries, settings: { ...DEFAULT_SETTINGS, ...d.settings } }); setImp('')
              } catch { setStatus('Sauvegarde invalide.') }
            }}>Restaurer</button>
            {!confirm
              ? <button className="danger" onClick={() => setConfirm(true)}>Effacer toutes les heures</button>
              : <div className="acts"><span>Effacer {count} {count > 1 ? 'jours' : 'jour'} ?</span>
                  <button className="danger" onClick={() => { replace({ ...data, entries: [] }); setConfirm(false) }}>Oui, effacer</button>
                  <button onClick={() => setConfirm(false)}>Non</button></div>}
          </div>
        </details>
      </div>
    </section>
  )
}
