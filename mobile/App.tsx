/**
 * Mes heures d'intérim — version mobile (React Native, sans Expo).
 * La logique de calcul est partagée avec la version web : ../shared/core.ts
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share,
  StatusBar, StyleSheet, Text, TextInput, View, useColorScheme, useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_SETTINGS, STORAGE_KEY, addDays, dayNum, dayShort, entryMinutes, estimatePay,
  fmtDate, fmtDecimal, fmtEuro, fmtHours, fmtWeek, isValidTime, isoWeek, monthName,
  sampleData, sortEntries, summarizeMonth, summarizeWeek, toCSV, toMin, today, uid,
  weekDays, weekReport, weekStart,
} from '../shared/core';
import type { Data, Entry, Settings } from '../shared/core';

type Tab = 'semaine' | 'mois' | 'reglages';
type Draft = Omit<Entry, 'pause'> & { pause: string };

const GREEN = '#00a86b';
const PINK = '#ffd6e0';
const NIGHT = '#04140d';

const light = { bg: '#ffffff', ink: '#0b0f0d', soft: '#5a6560', line: '#e4ebe7', card: '#f4f8f6', danger: '#c4223f' };
const dark = { bg: NIGHT, ink: '#eef7f2', soft: '#9fb3a9', line: '#163326', card: '#0a2218', danger: '#ff7f97' };
type Theme = typeof light;
const ThemeCtx = React.createContext<Theme>(light);
const useT = () => React.useContext(ThemeCtx);

export default function App() {
  const scheme = useColorScheme();
  const t = scheme === 'dark' ? dark : light;
  return (
    <SafeAreaProvider>
      <ThemeCtx.Provider value={t}>
        <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} />
        <Root />
      </ThemeCtx.Provider>
    </SafeAreaProvider>
  );
}

function Root() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>('semaine');
  const [monday, setMonday] = useState(() => weekStart(today()));
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: Data } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (!raw) return setData(sampleData());
        const d = JSON.parse(raw) as Data;
        setData({ entries: d.entries ?? [], settings: { ...DEFAULT_SETTINGS, ...d.settings } });
      })
      .catch(() => setData(sampleData()));
  }, []);

  useEffect(() => {
    if (data) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  }, [data]);

  const missions = useMemo(() => [...new Set((data?.entries ?? []).map(e => e.mission).filter(Boolean))], [data]);

  if (!data) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const s = data.settings;

  const notify = (text: string, undo?: Data) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), 5000);
  };
  const share = (message: string) => Share.share({ message }).catch(() => {});

  const openNew = (date: string) => {
    const last = sortEntries(data.entries).at(-1);
    setDraft({ id: '', date, start: last?.start ?? '08:00', end: last?.end ?? '17:00', pause: String(last?.pause ?? 60), mission: last?.mission ?? '', note: '' });
  };
  const save = (d: Draft) => {
    const e: Entry = { ...d, pause: Math.max(0, parseInt(d.pause, 10) || 0), id: d.id || uid() };
    setData(p => p && ({ ...p, entries: d.id ? p.entries.map(x => (x.id === d.id ? e : x)) : [...p.entries, e] }));
    setDraft(null);
    notify(d.id ? 'Saisie modifiée' : `${fmtHours(entryMinutes(e))} ajoutées le ${fmtDate(e.date)}`);
  };
  const remove = (id: string) => {
    const before = data;
    setData(p => p && ({ ...p, entries: p.entries.filter(x => x.id !== id) }));
    setDraft(null);
    notify('Saisie supprimée', before);
  };
  const setSettings = (patch: Partial<Settings>) => setData(p => p && ({ ...p, settings: { ...p.settings, ...patch } }));

  const TABS: [Tab, string][] = [['semaine', 'Semaine'], ['mois', 'Mois'], ['reglages', 'Réglages']];
  const thisWeek = monday <= today() && today() <= addDays(monday, 6);

  return (
    <View style={[st.fill, { backgroundColor: t.bg, flexDirection: wide ? 'row' : 'column' }]}>
      {wide && (
        <View style={[st.side, { paddingTop: insets.top + 24, borderColor: t.line }]}>
          <Text style={[st.brand, { color: t.ink }]}>Mes heures{'\n'}d'intérim</Text>
          {TABS.map(([id, label]) => (
            <Pressable key={id} onPress={() => setTab(id)} style={[st.sideBtn, tab === id && { backgroundColor: PINK }]}>
              <Text style={[st.tabTxt, { color: tab === id ? NIGHT : t.soft }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView style={st.fill} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 140, paddingHorizontal: Math.max(16, insets.left), maxWidth: 1240, width: '100%', alignSelf: 'center' }}>
        {tab === 'semaine' && (
          <WeekView data={data} monday={monday} setMonday={setMonday} wide={wide} onAdd={openNew}
            onEdit={e => setDraft({ ...e, pause: String(e.pause), note: e.note ?? '' })}
            onShare={() => share(weekReport(data.entries, monday, s))} />
        )}
        {tab === 'mois' && (
          <MonthView data={data} month={month} setMonth={setMonth} wide={wide}
            onShare={() => share(toCSV(data.entries.filter(e => e.date.startsWith(`${month.y}-${String(month.m + 1).padStart(2, '0')}`))))}
            openWeek={m => { setMonday(m); setTab('semaine'); }} />
        )}
        {tab === 'reglages' && (
          <SettingsView s={s} set={setSettings} count={data.entries.length} wide={wide}
            onExport={() => share(JSON.stringify(data))}
            onSample={() => { const b = data; setData(sampleData()); notify('Exemple rechargé', b); }}
            onClear={() => Alert.alert('Tout effacer ?', `${data.entries.length} saisies seront supprimées.`, [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Effacer', style: 'destructive', onPress: () => { const b = data; setData({ entries: [], settings: s }); notify('Saisies effacées', b); } },
            ])} />
        )}
      </ScrollView>

      {tab === 'semaine' && (
        <Pressable accessibilityRole="button" accessibilityLabel="Ajouter des heures"
          onPress={() => openNew(thisWeek ? today() : monday)}
          style={[st.fab, { bottom: (wide ? 24 : 84) + insets.bottom, backgroundColor: t === dark ? PINK : NIGHT }]}>
          <Text style={[st.fabTxt, { color: t === dark ? NIGHT : '#fff' }]}>＋  Ajouter</Text>
        </Pressable>
      )}

      {!wide && (
        <View style={[st.tabbar, { paddingBottom: insets.bottom + 6, backgroundColor: t.bg, borderColor: t.line }]}>
          {TABS.map(([id, label]) => (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)}
              style={[st.tabBtn, tab === id && { backgroundColor: PINK }]}>
              <Text style={[st.tabTxt, { color: tab === id ? NIGHT : t.soft }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {toast && (
        <View style={[st.toast, { bottom: (wide ? 96 : 156) + insets.bottom }]}>
          <Text style={st.toastTxt}>{toast.text}</Text>
          {toast.undo && (
            <Pressable onPress={() => { setData(toast.undo!); setToast(null); }} hitSlop={10}>
              <Text style={st.undo}>Annuler</Text>
            </Pressable>
          )}
        </View>
      )}

      <EntrySheet draft={draft} missions={missions} onClose={() => setDraft(null)} onSave={save} onDelete={remove} />
    </View>
  );
}

/* ---------------- Éléments communs ---------------- */
function Pager({ title, sub, onPrev, onNext }: { title: string; sub: string; onPrev?: () => void; onNext?: () => void }) {
  const t = useT();
  return (
    <View style={st.pager}>
      {onPrev && <Pressable accessibilityLabel="Précédent" onPress={onPrev} style={[st.round, { backgroundColor: t.card }]}><Text style={[st.arrow, { color: t.ink }]}>‹</Text></Pressable>}
      <View style={st.fill}>
        <Text style={[st.h1, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <Text style={{ color: t.soft, fontSize: 15 }}>{sub}</Text>
      </View>
      {onNext && <Pressable accessibilityLabel="Suivant" onPress={onNext} style={[st.round, { backgroundColor: t.card }]}><Text style={[st.arrow, { color: t.ink }]}>›</Text></Pressable>}
    </View>
  );
}

function Btn({ label, onPress, color = NIGHT, style }: { label: string; onPress: () => void; color?: string; style?: object }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.ghost, { borderColor: color, opacity: pressed ? 0.6 : 1 }, style]}>
      <Text style={[st.ghostTxt, { color }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- Semaine ---------------- */
function WeekView({ data, monday, setMonday, wide, onAdd, onEdit, onShare }: {
  data: Data; monday: string; setMonday: (m: string) => void; wide: boolean
  onAdd: (d: string) => void; onEdit: (e: Entry) => void; onShare: () => void
}) {
  const t = useT();
  const s = data.settings;
  const w = summarizeWeek(data.entries, monday, s);
  const pay = estimatePay(w.gross, s);
  const th = s.threshold * 60;
  const scale = Math.max(w.total, th + 8 * 60);
  const td = today();

  return (
    <>
      <Pager title={`Semaine ${isoWeek(monday)}`} sub={fmtWeek(monday)} onPrev={() => setMonday(addDays(monday, -7))} onNext={() => setMonday(addDays(monday, 7))} />
      {monday !== weekStart(td) && (
        <Pressable onPress={() => setMonday(weekStart(td))} style={[st.chip, { borderColor: t.ink }]}><Text style={{ color: t.ink, fontWeight: '700' }}>Revenir à cette semaine</Text></Pressable>
      )}
      <View style={[st.cols, wide && st.colsWide]}>
        <View style={[st.hero, wide && st.left]}>
          <Text style={st.big}>{fmtHours(w.total)}</Text>
          <Text style={st.heroSub}>travaillées sur {w.days} jour{w.days > 1 ? 's' : ''} · {fmtDecimal(w.total)} h</Text>
          <View style={st.meterWrap}>
            <Text style={[st.thLbl, { left: `${(th / scale) * 100}%` }]}>{s.threshold}h</Text>
            <View style={st.meter}>
              <View style={[st.meterFill, { width: `${(Math.min(w.total, th) / scale) * 100}%` }]} />
              <View style={[st.meterOt, { width: `${(Math.max(w.total - th, 0) / scale) * 100}%` }]} />
            </View>
            <View style={[st.thMark, { left: `${(th / scale) * 100}%` }]} />
          </View>
          <View style={st.figs}>
            {[['Normales', fmtHours(w.normal)], ['Sup. 25 %', fmtHours(w.ot25)], ['Sup. 50 %', fmtHours(w.ot50)], ['Brut estimé*', fmtEuro(pay.total)]].map(([k, v], i) => (
              <View key={k} style={[st.fig, i === 3 && { backgroundColor: PINK }]}>
                <Text style={st.figK}>{k}</Text>
                <Text style={st.figV} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
              </View>
            ))}
          </View>
          <Btn label="Partager le relevé avec l'agence" onPress={onShare} />
        </View>

        <View style={[st.days, wide && st.right]}>
          {weekDays(monday).map(d => {
            const list = sortEntries(data.entries.filter(e => e.date === d));
            const tot = list.reduce((a, e) => a + entryMinutes(e), 0);
            return (
              <View key={d} style={[st.day, { backgroundColor: list.length ? t.card : 'transparent', borderColor: d === td ? GREEN : list.length ? 'transparent' : t.line, borderStyle: list.length || d === td ? 'solid' : 'dashed' }]}>
                <View style={st.date}>
                  <Text style={{ color: t.soft, fontSize: 13 }}>{dayShort(d)}</Text>
                  <Text style={[st.dateNum, { color: t.ink }]}>{dayNum(d)}</Text>
                </View>
                <View style={[st.fill, { gap: 4 }]}>
                  {list.map(e => (
                    <Pressable key={e.id} onPress={() => onEdit(e)} style={[st.item, { backgroundColor: t.bg }]}>
                      <Text style={[st.time, { color: t.ink }]}>{e.start} – {e.end}</Text>
                      <Text style={{ color: t.soft, fontSize: 13 }} numberOfLines={1}>{e.mission || 'Sans mission'}{e.pause ? ` · pause ${e.pause} min` : ''}</Text>
                    </Pressable>
                  ))}
                  {!list.length && <Text style={{ color: t.soft }}>{d > td ? '—' : 'Repos'}</Text>}
                </View>
                {!!tot && <Text style={[st.dtot, { color: t.ink }]}>{fmtHours(tot)}</Text>}
                <Pressable accessibilityLabel={`Ajouter des heures le ${fmtDate(d)}`} onPress={() => onAdd(d)} style={st.plus}><Text style={st.plusTxt}>+</Text></Pressable>
              </View>
            );
          })}
        </View>
      </View>
      <Text style={[st.fine, { color: t.soft }]}>* Estimation brute : taux {fmtEuro(s.rate)}/h, majorations 25 % puis 50 % au-delà de {s.threshold}h, IFM {s.ifm} % et congés payés {s.iccp} %. À vérifier sur votre fiche de paie.</Text>
    </>
  );
}

/* ---------------- Mois ---------------- */
function MonthView({ data, month, setMonth, wide, onShare, openWeek }: {
  data: Data; month: { y: number; m: number }; setMonth: (m: { y: number; m: number }) => void; wide: boolean
  onShare: () => void; openWeek: (monday: string) => void
}) {
  const t = useT();
  const s = data.settings;
  const sum = summarizeMonth(data.entries, month.y, month.m, s);
  const shift = (n: number) => { const d = new Date(month.y, month.m + n, 1); setMonth({ y: d.getFullYear(), m: d.getMonth() }); };
  const th = s.threshold * 60;
  const max = Math.max(th + 8 * 60, ...sum.weeks.map(w => w.total));
  const name = monthName(month.m);
  const rows: [string, number][] = [['Heures + majorations', sum.pay.base], [`Fin de mission (${s.ifm} %)`, sum.pay.ifm], [`Congés payés (${s.iccp} %)`, sum.pay.iccp]];

  return (
    <>
      <Pager title={`${name[0].toUpperCase()}${name.slice(1)} ${month.y}`} sub={`${sum.days} jour${sum.days > 1 ? 's' : ''} travaillé${sum.days > 1 ? 's' : ''}`} onPrev={() => shift(-1)} onNext={() => shift(1)} />
      <View style={[st.cols, wide && st.colsWide]}>
        <View style={[st.hero, wide && st.left]}>
          <Text style={st.big}>{fmtHours(Math.round(sum.total))}</Text>
          <Text style={st.heroSub}>dont {fmtHours(Math.round(sum.ot))} d'heures supplémentaires</Text>
          {rows.map(([k, v]) => (
            <View key={k} style={st.payRow}><Text style={st.payK}>{k}</Text><Text style={st.payV}>{fmtEuro(v)}</Text></View>
          ))}
          <View style={st.payTot}><Text style={[st.payK, { fontWeight: '700', fontSize: 16 }]}>Brut estimé</Text><Text style={[st.payV, { fontSize: 26 }]}>{fmtEuro(sum.pay.total)}</Text></View>
          <Btn label="Partager le tableau (CSV)" onPress={onShare} />
        </View>
        <View style={[st.panel, { backgroundColor: t.card }, wide && st.right]}>
          <Text style={[st.h2, { color: t.ink }]}>Par semaine</Text>
          {!sum.weeks.length && <Text style={{ color: t.soft }}>Aucune heure saisie ce mois-ci.</Text>}
          {sum.weeks.map(w => (
            <Pressable key={w.monday} onPress={() => openWeek(w.monday)} style={st.barRow}>
              <View style={{ width: 70 }}>
                <Text style={{ color: t.ink, fontWeight: '700' }}>S{isoWeek(w.monday)}</Text>
                <Text style={{ color: t.soft, fontSize: 12 }}>{fmtWeek(w.monday).split(' ').slice(0, 3).join(' ')}</Text>
              </View>
              <View style={[st.track, { backgroundColor: t.line }]}>
                <View style={{ width: `${(Math.min(w.total, th) / max) * 100}%`, backgroundColor: GREEN, borderTopLeftRadius: 7, borderBottomLeftRadius: 7 }} />
                <View style={{ width: `${(Math.max(w.total - th, 0) / max) * 100}%`, backgroundColor: '#ff8fab', borderTopRightRadius: 7, borderBottomRightRadius: 7 }} />
              </View>
              <Text style={[st.barVal, { color: t.ink }]}>{fmtHours(w.total)}</Text>
            </Pressable>
          ))}
          <Text style={[st.fine, { color: t.soft }]}>Rose : heures au-delà de {s.threshold}h. Les semaines à cheval sur deux mois sont réparties au prorata des jours.</Text>
        </View>
      </View>
    </>
  );
}

/* ---------------- Réglages ---------------- */
function NumField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const t = useT();
  const [txt, setTxt] = useState(String(value).replace('.', ','));
  useEffect(() => { setTxt(String(value).replace('.', ',')); }, [value]);
  return (
    <View style={st.field}>
      <Text style={[st.label, { color: t.ink }]}>{label}</Text>
      <TextInput value={txt} keyboardType="decimal-pad" style={[st.input, { color: t.ink, borderColor: t.line, backgroundColor: t.bg }]}
        onChangeText={v => { setTxt(v); const n = parseFloat(v.replace(',', '.')); if (!Number.isNaN(n)) onChange(n); }} />
    </View>
  );
}

function SettingsView({ s, set, count, wide, onExport, onSample, onClear }: {
  s: Settings; set: (p: Partial<Settings>) => void; count: number; wide: boolean
  onExport: () => void; onSample: () => void; onClear: () => void
}) {
  const t = useT();
  return (
    <>
      <Pager title="Réglages" sub={`${count} saisie${count > 1 ? 's' : ''} sur cet appareil`} />
      <View style={[st.cols, wide && st.colsWide]}>
        <View style={[st.panel, { backgroundColor: t.card, gap: 12 }, wide && st.left]}>
          <Text style={[st.h2, { color: t.ink }]}>Ma paie</Text>
          <View style={st.field}>
            <Text style={[st.label, { color: t.ink }]}>Agence d'intérim</Text>
            <TextInput value={s.agency} onChangeText={v => set({ agency: v })} placeholder="Nom de l'agence" placeholderTextColor={t.soft}
              style={[st.input, { color: t.ink, borderColor: t.line, backgroundColor: t.bg }]} />
          </View>
          <NumField label="Taux horaire brut (€)" value={s.rate} onChange={n => set({ rate: n })} />
          <NumField label="Durée hebdo avant heures sup. (h)" value={s.threshold} onChange={n => set({ threshold: n })} />
          <View style={st.row2}>
            <View style={st.fill}><NumField label="IFM (%)" value={s.ifm} onChange={n => set({ ifm: n })} /></View>
            <View style={st.fill}><NumField label="Congés payés (%)" value={s.iccp} onChange={n => set({ iccp: n })} /></View>
          </View>
        </View>
        <View style={[st.panel, { backgroundColor: t.card, gap: 12 }, wide && st.right]}>
          <Text style={[st.h2, { color: t.ink }]}>Mes données</Text>
          <Btn label="Exporter une sauvegarde" color={t.ink} onPress={onExport} />
          <Btn label="Recharger l'exemple" color={t.ink} onPress={onSample} />
          <Btn label="Effacer toutes les saisies" color={t.danger} onPress={onClear} />
        </View>
      </View>
    </>
  );
}

/* ---------------- Saisie ---------------- */
const PRESETS: [string, string, string][] = [['Journée', '08:00', '17:00'], ['Matin', '05:00', '13:00'], ['Après-midi', '13:00', '21:00'], ['Nuit', '21:00', '05:00']];

const shiftTime = (hhmm: string, delta: number) => {
  const m = ((toMin(isValidTime(hhmm) ? hhmm : '08:00') + delta) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const maskTime = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const t = useT();
  return (
    <View style={[st.field, st.fill]}>
      <Text style={[st.label, { color: t.ink }]}>{label}</Text>
      <View style={st.timeRow}>
        <Pressable accessibilityLabel={`${label} moins 15 minutes`} onPress={() => onChange(shiftTime(value, -15))} style={[st.step, { backgroundColor: t.card }]}><Text style={[st.stepTxt, { color: t.ink }]}>−</Text></Pressable>
        <TextInput value={value} onChangeText={v => onChange(maskTime(v))} keyboardType="number-pad" maxLength={5}
          style={[st.input, st.timeInput, { color: t.ink, borderColor: isValidTime(value) ? t.line : t.danger, backgroundColor: t.bg }]} />
        <Pressable accessibilityLabel={`${label} plus 15 minutes`} onPress={() => onChange(shiftTime(value, 15))} style={[st.step, { backgroundColor: t.card }]}><Text style={[st.stepTxt, { color: t.ink }]}>+</Text></Pressable>
      </View>
    </View>
  );
}

function EntrySheet({ draft, missions, onClose, onSave, onDelete }: {
  draft: Draft | null; missions: string[]; onClose: () => void; onSave: (d: Draft) => void; onDelete: (id: string) => void
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Draft | null>(draft);
  useEffect(() => { setD(draft); }, [draft]);
  if (!d) return null;
  const ok = isValidTime(d.start) && isValidTime(d.end);
  const mins = ok ? entryMinutes({ start: d.start, end: d.end, pause: parseInt(d.pause, 10) || 0 }) : 0;
  const up = (p: Partial<Draft>) => setD({ ...d, ...p });
  const sugg = missions.filter(m => m !== d.mission && m.toLowerCase().includes(d.mission.toLowerCase())).slice(0, 4);

  return (
    <Modal visible={!!draft} transparent animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.scrim}>
        <Pressable style={st.fill} onPress={onClose} accessibilityLabel="Fermer" />
        <View style={[st.sheet, { backgroundColor: t.bg, paddingBottom: insets.bottom + 16 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            <View style={st.sheetHead}>
              <Text style={[st.h2, { color: t.ink, marginBottom: 0 }]}>{draft?.id ? 'Modifier' : 'Ajouter'} des heures</Text>
              <Pressable onPress={onClose} style={[st.round, { backgroundColor: t.card }]} accessibilityLabel="Fermer"><Text style={[st.arrow, { color: t.ink }]}>×</Text></Pressable>
            </View>

            <View style={[st.dateRow, { backgroundColor: t.card }]}>
              <Pressable onPress={() => up({ date: addDays(d.date, -1) })} style={st.round} accessibilityLabel="Jour précédent"><Text style={[st.arrow, { color: t.ink }]}>‹</Text></Pressable>
              <Text style={[st.dateTxt, { color: t.ink }]}>{fmtDate(d.date)}</Text>
              <Pressable onPress={() => up({ date: addDays(d.date, 1) })} style={st.round} accessibilityLabel="Jour suivant"><Text style={[st.arrow, { color: t.ink }]}>›</Text></Pressable>
            </View>

            <View style={st.presets}>
              {PRESETS.map(([n, a, b]) => {
                const on = d.start === a && d.end === b;
                return (
                  <Pressable key={n} onPress={() => up({ start: a, end: b })} style={[st.preset, { backgroundColor: on ? PINK : t.card }]}>
                    <Text style={{ color: on ? NIGHT : t.ink, fontWeight: on ? '700' : '500' }}>{n}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={st.row2}>
              <TimeField label="Début" value={d.start} onChange={v => up({ start: v })} />
              <TimeField label="Fin" value={d.end} onChange={v => up({ end: v })} />
            </View>

            <View style={st.field}>
              <Text style={[st.label, { color: t.ink }]}>Pause (minutes)</Text>
              <View style={st.presets}>
                {['0', '30', '45', '60'].map(p => (
                  <Pressable key={p} onPress={() => up({ pause: p })} style={[st.preset, { backgroundColor: d.pause === p ? PINK : t.card }]}>
                    <Text style={{ color: d.pause === p ? NIGHT : t.ink, fontWeight: '600' }}>{p} min</Text>
                  </Pressable>
                ))}
                <TextInput value={d.pause} onChangeText={v => up({ pause: v.replace(/\D/g, '') })} keyboardType="number-pad"
                  style={[st.input, { width: 80, color: t.ink, borderColor: t.line }]} />
              </View>
            </View>

            <View style={st.field}>
              <Text style={[st.label, { color: t.ink }]}>Mission / entreprise</Text>
              <TextInput value={d.mission} onChangeText={v => up({ mission: v })} placeholder="Ex. Logistique Nord" placeholderTextColor={t.soft}
                style={[st.input, { color: t.ink, borderColor: t.line }]} />
              {!!sugg.length && (
                <View style={st.presets}>
                  {sugg.map(m => <Pressable key={m} onPress={() => up({ mission: m })} style={[st.preset, { backgroundColor: t.card }]}><Text style={{ color: t.ink }}>{m}</Text></Pressable>)}
                </View>
              )}
            </View>

            <View style={st.field}>
              <Text style={[st.label, { color: t.ink }]}>Note</Text>
              <TextInput value={d.note ?? ''} onChangeText={v => up({ note: v })} placeholder="Facultatif" placeholderTextColor={t.soft} multiline
                style={[st.input, { color: t.ink, borderColor: t.line, minHeight: 64 }]} />
            </View>

            <View style={st.sum}>
              <Text style={{ color: NIGHT, fontWeight: '500' }}>Durée</Text>
              <Text style={st.sumV}>{fmtHours(mins)}</Text>
              {ok && d.end <= d.start && <Text style={{ color: NIGHT, marginLeft: 'auto' }}>fin le lendemain</Text>}
            </View>

            <View style={st.row2}>
              {!!draft?.id && (
                <Pressable onPress={() => onDelete(draft.id)} style={[st.ghost, { borderColor: t.danger, paddingHorizontal: 18 }]}>
                  <Text style={[st.ghostTxt, { color: t.danger }]}>Supprimer</Text>
                </Pressable>
              )}
              <Pressable disabled={!ok} onPress={() => onSave(d)} style={[st.primary, { backgroundColor: t === dark ? PINK : NIGHT, opacity: ok ? 1 : 0.4 }]}>
                <Text style={[st.primaryTxt, { color: t === dark ? NIGHT : '#fff' }]}>Enregistrer</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  side: { width: 200, paddingHorizontal: 14, gap: 6, borderRightWidth: 1 },
  sideBtn: { minHeight: 48, borderRadius: 14, justifyContent: 'center', paddingHorizontal: 14 },
  brand: { fontSize: 18, fontWeight: '800', marginBottom: 24, marginLeft: 6 },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 6, paddingTop: 6, paddingHorizontal: 8, borderTopWidth: 1 },
  tabBtn: { flex: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tabTxt: { fontSize: 15, fontWeight: '600' },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  h1: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  h2: { fontSize: 22, fontWeight: '800', marginBottom: 6 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  arrow: { fontSize: 26, lineHeight: 30 },
  chip: { alignSelf: 'flex-start', borderWidth: 2, borderRadius: 22, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center', marginBottom: 14 },
  cols: { gap: 16 },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  left: { flex: 5 },
  right: { flex: 7 },
  hero: { backgroundColor: GREEN, borderRadius: 24, padding: 20 },
  big: { fontSize: 76, fontWeight: '800', color: NIGHT, letterSpacing: -2, lineHeight: 80 },
  heroSub: { color: NIGHT, fontWeight: '500', marginBottom: 14 },
  meterWrap: { marginTop: 16, marginBottom: 18 },
  meter: { height: 18, borderRadius: 9, backgroundColor: 'rgba(4,20,13,0.18)', flexDirection: 'row', overflow: 'hidden' },
  meterFill: { backgroundColor: NIGHT },
  meterOt: { backgroundColor: PINK },
  thMark: { position: 'absolute', top: 14, bottom: -6, width: 2, backgroundColor: NIGHT },
  thLbl: { fontSize: 13, fontWeight: '700', color: NIGHT, marginLeft: -14, marginBottom: 2 },
  figs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  fig: { flexGrow: 1, flexBasis: '45%', backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 14, padding: 12 },
  figK: { fontSize: 13, color: NIGHT, fontWeight: '500' },
  figV: { fontSize: 24, color: NIGHT, fontWeight: '800' },
  ghost: { minHeight: 48, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  ghostTxt: { fontWeight: '700', fontSize: 16 },
  days: { gap: 8 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingLeft: 10, borderRadius: 18, borderWidth: 2, minHeight: 64 },
  date: { width: 44, alignItems: 'center' },
  dateNum: { fontSize: 24, fontWeight: '800' },
  item: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, minHeight: 44, justifyContent: 'center' },
  time: { fontWeight: '700', fontSize: 16, fontVariant: ['tabular-nums'] },
  dtot: { fontWeight: '800', fontSize: 17, fontVariant: ['tabular-nums'] },
  plus: { width: 44, height: 44, borderRadius: 22, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  plusTxt: { fontSize: 24, fontWeight: '700', color: NIGHT },
  fine: { fontSize: 13, marginTop: 16 },
  fab: { position: 'absolute', right: 16, height: 56, paddingHorizontal: 22, borderRadius: 28, justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  fabTxt: { fontWeight: '800', fontSize: 17 },
  toast: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: NIGHT, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16 },
  toastTxt: { color: '#fff', flex: 1 },
  undo: { color: PINK, fontWeight: '800' },
  panel: { borderRadius: 24, padding: 20 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderColor: 'rgba(4,20,13,0.2)' },
  payK: { color: NIGHT, fontSize: 14 },
  payV: { color: NIGHT, fontWeight: '800', fontSize: 18 },
  payTot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: PINK, borderRadius: 14, padding: 14, marginVertical: 14 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  track: { flex: 1, height: 14, borderRadius: 7, flexDirection: 'row' },
  barVal: { width: 56, textAlign: 'right', fontWeight: '800' },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '500' },
  input: { minHeight: 48, borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  row2: { flexDirection: 'row', gap: 12 },
  scrim: { flex: 1, backgroundColor: 'rgba(4,20,13,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, padding: 4 },
  dateTxt: { fontSize: 17, fontWeight: '700' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  preset: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeInput: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '700', paddingHorizontal: 4 },
  step: { width: 36, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 22, fontWeight: '700' },
  sum: { flexDirection: 'row', alignItems: 'baseline', gap: 10, backgroundColor: GREEN, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 },
  sumV: { fontSize: 28, fontWeight: '800', color: NIGHT },
  primary: { flex: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  primaryTxt: { fontWeight: '800', fontSize: 17 },
});
