/**
 * Mes heures d'intérim — version mobile (React Native, sans Expo).
 * La logique de calcul est partagée avec la version web : ../shared/core.ts
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share,
  StatusBar, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  STORAGE_KEY, addDays, dayLong, emptyData, entryMinutes, entryOf, estimatePay, fmtDecimal,
  fmtEuro, fmtHours, fmtShort, fmtWeek, fmtWeekLong, isValidTime, isoWeek, mailtoUrl, monthName,
  parseStored, setDay, summarizeMonth, summarizeWeek, toCSV, today, weekDays, weekReport, weekStart,
} from '../shared/core';
import type { Data, Entry, Settings } from '../shared/core';

// Palette bleu nuit
const C = {
  bg: '#0a2540', card: '#123459', field: '#0d2c4d', line: '#24507d',
  ink: '#ffffff', soft: '#b9cde3', mute: '#7f9bb9', zero: '#5f7d9c',
  sky: '#8fd3ff', pink: '#ff5c8a',
};
const SCALE = 48;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [data, setData] = useState<Data | null>(null);
  const [monday, setMonday] = useState(() => weekStart(today()));
  const [status, setStatus] = useState('Chargement…');
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => setData(parseStored(raw)))
      .catch(() => setData(emptyData()))
      .finally(() => setStatus('Prêt. Tes heures sont enregistrées automatiquement.'));
  }, []);

  useEffect(() => {
    if (!data) return;
    if (!loaded.current) { loaded.current = true; return; }
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      .then(() => setStatus('Enregistré ✓'))
      .catch(() => setStatus('Pas enregistré : réessaie.'));
  }, [data]);

  const missions = useMemo(() => [...new Set((data?.entries ?? []).map(e => e.mission).filter(Boolean))], [data]);

  if (!data) return <View style={[st.fill, { backgroundColor: C.bg }]} />;
  const s = data.settings;
  const w = summarizeWeek(data.entries, monday, s);
  const pay = estimatePay(w.gross, s);
  const th = s.threshold * 60;
  const t = today();

  const editDay = (date: string, patch: Partial<Entry> | null) =>
    setData(p => p && ({ ...p, entries: setDay(p.entries, date, patch) }));
  const setSettings = (patch: Partial<Settings>) => setData(p => p && ({ ...p, settings: { ...p.settings, ...patch } }));

  const sub = [
    `${w.days} ${w.days > 1 ? 'jours travaillés' : 'jour travaillé'}`,
    w.total > th ? `${fmtHours(w.total - th)} au-delà de ${s.threshold} h` : '',
    w.total ? `≈ ${fmtEuro(pay.total)} brut` : '',
  ].filter(Boolean).join(' · ');
  const pad = { paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right) };
  const inner = { width: '100%' as const, maxWidth: wide ? 1160 : 760, alignSelf: 'center' as const };

  return (
    <KeyboardAvoidingView style={[st.fill, { backgroundColor: C.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} style={st.fill} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* ---------- En-tête ---------- */}
        <View style={[st.header, pad, { paddingTop: insets.top + 24 }]}>
          <View style={inner}>
            <Text style={st.h1}>Mes heures d'intérim</Text>
            <Text style={st.soft}>Note tes horaires chaque jour, envoie le relevé le vendredi.</Text>
            <Nav label={`Semaine ${isoWeek(monday)}`} sub={fmtWeekLong(monday)}
              onPrev={() => setMonday(addDays(monday, -7))} onNext={() => setMonday(addDays(monday, 7))} />
            {monday !== weekStart(t) && (
              <Pressable onPress={() => setMonday(weekStart(t))} style={st.link}><Text style={st.linkTxt}>Revenir à cette semaine</Text></Pressable>
            )}
            <View style={st.big}>
              <Text style={st.bigNum}>{fmtHours(w.total)}</Text>
              <Text style={[st.soft, st.shrink]}>{sub}</Text>
            </View>
            <View style={st.bar}>
              <View style={[st.barFill, { width: `${Math.min(100, (w.total / (SCALE * 60)) * 100)}%` }]} />
              <View style={[st.barMark, { left: `${(s.threshold / SCALE) * 100}%` }]} />
            </View>
            <View style={st.legend}>
              <Text style={st.legendTxt}>0 h</Text>
              <Text style={[st.legendTxt, st.legendTh, { left: `${(s.threshold / SCALE) * 100}%` }]}>{s.threshold} h</Text>
              <Text style={st.legendTxt}>{SCALE} h</Text>
            </View>
            <Text style={st.status}>{status}</Text>
          </View>
        </View>

        {/* ---------- Jours ---------- */}
        <View style={[pad, { paddingVertical: 22 }]}>
          <View style={[inner, st.days, wide && st.daysWide]}>
            {weekDays(monday).map((d, i) => (
              <DayCard key={d} date={d} entry={entryOf(data.entries, d)} isToday={d === t} first={i === 0} wide={wide}
                placeholder={s.mission || 'Ex. entrepôt, client…'} missions={missions}
                onChange={p => editDay(d, p)}
                onCopy={() => {
                  const prev = entryOf(data.entries, addDays(d, -1));
                  if (!prev || !entryMinutes(prev)) { setStatus('Rien à copier pour la veille.'); return; }
                  editDay(d, { start: prev.start, end: prev.end, pause: prev.pause, mission: prev.mission });
                }}
                onClear={() => editDay(d, null)} />
            ))}
          </View>
        </View>

        {/* ---------- Envoyer ---------- */}
        <View style={[st.send, pad]}>
          <View style={inner}>
            <Text style={st.sendH}>Envoyer la semaine</Text>
            <Text style={st.sendP}>Le relevé se met à jour tout seul. Partage-le ou ouvre-le dans ton appli mail.</Text>
            <View style={st.pre}><Text style={st.preTxt}>{weekReport(data.entries, monday, s)}</Text></View>
            <View style={st.row}>
              <Pressable style={st.sendBtn} onPress={() => Share.share({ message: weekReport(data.entries, monday, s) }).catch(() => {})}>
                <Text style={st.sendBtnTxt}>Partager le relevé</Text>
              </Pressable>
              <Pressable style={[st.sendBtn, { backgroundColor: C.pink }]} onPress={() =>
                Linking.openURL(mailtoUrl(data.entries, monday, s)).catch(() =>
                  Alert.alert('Aucune appli mail', 'Utilise « Partager le relevé » pour l\'envoyer autrement.'))}>
                <Text style={st.sendBtnTxt}>Envoyer par e-mail</Text>
              </Pressable>
            </View>
            <Text style={st.sendNote}>
              {s.email ? `Destinataire : ${s.email}.` : "Ajoute l'e-mail de ton agence dans « Mes infos » ci-dessous pour le pré-remplir."}
            </Text>
          </View>
        </View>

        <MonthSection data={data} pad={pad} inner={inner} wide={wide}
          openWeek={m => { setMonday(m); scroll.current?.scrollTo({ y: 0, animated: true }); }} />

        <SettingsSection s={s} set={setSettings} data={data} pad={pad} inner={inner}
          onClear={() => Alert.alert('Tout effacer ?', 'Toutes tes heures seront supprimées de cet appareil.', [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Effacer', style: 'destructive', onPress: () => setData(p => p && ({ ...p, entries: [] })) },
          ])} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/* ---------- Éléments communs ---------- */
function Nav({ label, sub, onPrev, onNext }: { label: string; sub: string; onPrev: () => void; onNext: () => void }) {
  return (
    <View style={st.nav}>
      <Pressable accessibilityLabel="Précédent" onPress={onPrev} style={st.navBtn}><Text style={st.navArrow}>‹</Text></Pressable>
      <View style={st.navLab}>
        <Text style={st.navTxt}>{label}</Text>
        <Text style={st.navSub}>{sub}</Text>
      </View>
      <Pressable accessibilityLabel="Suivant" onPress={onNext} style={st.navBtn}><Text style={st.navArrow}>›</Text></Pressable>
    </View>
  );
}

function Field({ label, style, ...props }: { label: string; style?: object } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={[st.field, style]}>
      <Text style={st.label}>{label}</Text>
      <TextInput placeholderTextColor={C.mute} style={st.input} {...props} />
    </View>
  );
}

const maskTime = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

/* ---------- Carte d'un jour ---------- */
function DayCard({ date, entry, isToday, first, wide, placeholder, missions, onChange, onCopy, onClear }: {
  date: string; entry?: Entry; isToday: boolean; first: boolean; wide: boolean; placeholder: string; missions: string[]
  onChange: (p: Partial<Entry>) => void; onCopy: () => void; onClear: () => void
}) {
  const m = entry ? entryMinutes(entry) : 0;
  const bad = (v?: string) => !!v && v.length === 5 && !isValidTime(v);
  const [focus, setFocus] = useState(false);
  const sugg = focus ? missions.filter(x => x !== entry?.mission && x.toLowerCase().includes((entry?.mission ?? '').toLowerCase())).slice(0, 3) : [];
  return (
    <View style={[st.day, isToday && st.today, wide && st.dayWide]}>
      <View style={st.dh}>
        <Text style={st.dhTitle}>{dayLong(date)} <Text style={st.dhDate}>{fmtShort(date)}</Text></Text>
        <Text style={m ? st.dt : st.dtZero}>{m ? fmtHours(m) : '—'}</Text>
      </View>
      <View style={st.g}>
        <Field label="Début" style={st.fill} value={entry?.start ?? ''} placeholder="--:--" keyboardType="number-pad" maxLength={5}
          onChangeText={v => onChange({ start: maskTime(v) })} />
        <Field label="Fin" style={st.fill} value={entry?.end ?? ''} placeholder="--:--" keyboardType="number-pad" maxLength={5}
          onChangeText={v => onChange({ end: maskTime(v) })} />
        <Field label="Pause (min)" style={st.fill} value={entry?.pause ? String(entry.pause) : ''} placeholder="0" keyboardType="number-pad"
          onChangeText={v => onChange({ pause: parseInt(v.replace(/\D/g, ''), 10) || 0 })} />
      </View>
      {(bad(entry?.start) || bad(entry?.end)) && <Text style={st.hintBad}>Heure invalide : utilise le format 08:30.</Text>}
      {!!m && entry!.end <= entry!.start && <Text style={st.hint}>Fin le lendemain (poste de nuit)</Text>}
      <Field label="Mission / lieu" style={{ marginTop: 8 }} value={entry?.mission ?? ''} placeholder={placeholder}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onChangeText={v => onChange({ mission: v })} />
      {!!sugg.length && (
        <View style={st.acts}>
          {sugg.map(x => <Pressable key={x} onPress={() => onChange({ mission: x })} style={st.act}><Text style={st.actTxt}>{x}</Text></Pressable>)}
        </View>
      )}
      <View style={st.acts}>
        {!first && <Pressable onPress={onCopy} style={st.act}><Text style={st.actTxt}>Même horaire que la veille</Text></Pressable>}
        <Pressable onPress={onClear} style={st.act}><Text style={st.actTxt}>Repos / effacer</Text></Pressable>
      </View>
    </View>
  );
}

/* ---------- Ce mois-ci ---------- */
function MonthSection({ data, pad, inner, wide, openWeek }: {
  data: Data; pad: object; inner: object; wide: boolean; openWeek: (m: string) => void
}) {
  const [mo, setMo] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const s = data.settings;
  const sum = summarizeMonth(data.entries, mo.y, mo.m, s);
  const shift = (n: number) => { const d = new Date(mo.y, mo.m + n, 1); setMo({ y: d.getFullYear(), m: d.getMonth() }); };
  const th = s.threshold * 60;
  const max = Math.max(SCALE * 60, ...sum.weeks.map(w => w.total));
  const name = monthName(mo.m);
  const prefix = `${mo.y}-${String(mo.m + 1).padStart(2, '0')}`;
  const rows: [string, number][] = [['Heures + majorations', sum.pay.base], [`Fin de mission (${s.ifm} %)`, sum.pay.ifm], [`Congés payés (${s.iccp} %)`, sum.pay.iccp]];

  return (
    <View style={[st.month, pad]}>
      <View style={inner}>
        <Text style={st.h2}>Ce mois-ci</Text>
        <Nav label={`${name[0].toUpperCase()}${name.slice(1)} ${mo.y}`} sub={`${sum.days} ${sum.days > 1 ? 'jours travaillés' : 'jour travaillé'}`}
          onPrev={() => shift(-1)} onNext={() => shift(1)} />
        <View style={wide ? st.mgridWide : undefined}>
          <View style={wide ? st.fill : undefined}>
            <View style={st.big}>
              <Text style={st.bigNum}>{fmtHours(Math.round(sum.total))}</Text>
              <Text style={[st.soft, st.shrink]}>{sum.ot ? `dont ${fmtHours(Math.round(sum.ot))} d'heures sup.` : 'ce mois-ci'} · {fmtDecimal(sum.total)} h</Text>
            </View>
            <View style={{ marginTop: 16 }}>
              {rows.map(([k, v]) => (
                <View key={k} style={st.payRow}><Text style={st.soft}>{k}</Text><Text style={st.payV}>{fmtEuro(v)}</Text></View>
              ))}
              <View style={st.payTot}><Text style={st.payTotK}>Brut estimé</Text><Text style={st.payTotV}>{fmtEuro(sum.pay.total)}</Text></View>
            </View>
            <Text style={st.note}>Estimation : taux {fmtEuro(s.rate)}/h, +25 % puis +50 % au-delà de {s.threshold} h + 8 h. Seule ta fiche de paie fait foi.</Text>
          </View>
          <View style={wide ? st.fill : undefined}>
            <Text style={st.h3}>Par semaine</Text>
            {!sum.weeks.length && <Text style={st.soft}>Aucune heure saisie ce mois-ci.</Text>}
            {sum.weeks.map(w => (
              <Pressable key={w.monday} onPress={() => openWeek(w.monday)} style={st.barRow}>
                <View style={{ width: 72 }}>
                  <Text style={st.lbl}>S{isoWeek(w.monday)}</Text>
                  <Text style={st.lblSub}>{fmtWeek(w.monday).split(' ').slice(0, 3).join(' ')}</Text>
                </View>
                <View style={st.track}>
                  <View style={{ width: `${(Math.min(w.total, th) / max) * 100}%`, backgroundColor: C.sky }} />
                  <View style={{ width: `${(Math.max(w.total - th, 0) / max) * 100}%`, backgroundColor: C.pink }} />
                </View>
                <Text style={st.val}>{fmtHours(w.total)}</Text>
              </Pressable>
            ))}
            {!!sum.weeks.length && (
              <Pressable style={[st.ghost, { marginTop: 10 }]} onPress={() =>
                Share.share({ message: toCSV(data.entries.filter(e => e.date.startsWith(prefix) && entryMinutes(e))) }).catch(() => {})}>
                <Text style={st.ghostTxt}>Partager le tableau du mois (CSV)</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

/* ---------- Mes infos / réglages ---------- */
function Details({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={st.details}>
      <Pressable onPress={() => setOpen(!open)} style={st.summary} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={st.summaryTxt}>{open ? '▾' : '▸'}  {title}</Text>
      </Pressable>
      {open && <View style={{ gap: 10, marginTop: 6 }}>{children}</View>}
    </View>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [txt, setTxt] = useState(String(value).replace('.', ','));
  return (
    <Field label={label} value={txt} keyboardType="decimal-pad"
      onChangeText={v => { setTxt(v); const n = parseFloat(v.replace(',', '.')); if (!Number.isNaN(n)) onChange(n); }} />
  );
}

function SettingsSection({ s, set, data, pad, inner, onClear }: {
  s: Settings; set: (p: Partial<Settings>) => void; data: Data; pad: object; inner: object; onClear: () => void
}) {
  const count = data.entries.filter(e => entryMinutes(e)).length;
  return (
    <View style={[pad, { paddingTop: 18 }]}>
      <View style={inner}>
        <Details title="Mes infos (nom, agence, mission)">
          <Field label="Ton nom" value={s.name} placeholder="Prénom Nom" autoComplete="name" onChangeText={v => set({ name: v })} />
          <Field label="Agence d'intérim" value={s.agency} placeholder="Nom de l'agence" onChangeText={v => set({ agency: v })} />
          <Field label="E-mail de l'agence" value={s.email} placeholder="agence@exemple.fr" keyboardType="email-address" autoCapitalize="none"
            onChangeText={v => set({ email: v })} />
          <Field label="Mission / entreprise utilisatrice par défaut" value={s.mission} placeholder="Ex. entrepôt, client…" onChangeText={v => set({ mission: v })} />
        </Details>
        <Details title="Ma paie (taux, heures sup.)">
          <NumField label="Taux horaire brut (€)" value={s.rate} onChange={n => set({ rate: n })} />
          <NumField label="Heures sup. au-delà de (h/sem.)" value={s.threshold} onChange={n => set({ threshold: n })} />
          <NumField label="Fin de mission – IFM (%)" value={s.ifm} onChange={n => set({ ifm: n })} />
          <NumField label="Congés payés (%)" value={s.iccp} onChange={n => set({ iccp: n })} />
        </Details>
        <Details title={`Mes données (${count} ${count > 1 ? 'jours saisis' : 'jour saisi'})`}>
          <Pressable style={st.ghost} onPress={() => Share.share({ message: JSON.stringify(data) }).catch(() => {})}>
            <Text style={st.ghostTxt}>Exporter une sauvegarde</Text>
          </Pressable>
          <Pressable style={[st.ghost, { borderColor: C.pink }]} onPress={onClear}>
            <Text style={[st.ghostTxt, { color: C.pink }]}>Effacer toutes les heures</Text>
          </Pressable>
        </Details>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  header: { paddingBottom: 22, borderBottomWidth: 1, borderColor: C.line },
  h1: { color: C.ink, fontSize: 38, fontWeight: '300', lineHeight: 42, marginBottom: 6 },
  h2: { color: C.ink, fontSize: 28, fontWeight: '700', marginTop: 18 },
  h3: { color: C.ink, fontSize: 19, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  soft: { color: C.soft, fontSize: 16 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  navBtn: { width: 48, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  navArrow: { color: C.ink, fontSize: 24, fontWeight: '600', lineHeight: 28 },
  navLab: { flex: 1, alignItems: 'center' },
  navTxt: { color: C.ink, fontWeight: '600', fontSize: 16 },
  navSub: { color: C.soft, fontSize: 14 },
  link: { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
  linkTxt: { color: C.sky, fontWeight: '600', textDecorationLine: 'underline' },
  big: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 18 },
  bigNum: { color: C.sky, fontSize: 60, fontWeight: '700', lineHeight: 64 },
  bar: { height: 10, borderRadius: 6, backgroundColor: C.field, marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.sky },
  barMark: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: C.pink },
  legend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, height: 20 },
  legendTxt: { color: C.soft, fontSize: 13 },
  legendTh: { position: 'absolute', color: C.pink, marginLeft: -14 },
  status: { color: C.soft, fontSize: 14, marginTop: 10, minHeight: 20 },
  days: { gap: 12 },
  daysWide: { flexDirection: 'row', flexWrap: 'wrap' },
  day: { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.line },
  dayWide: { width: '49%', flexGrow: 1, flexBasis: '45%' },
  today: { borderColor: C.sky, borderWidth: 2 },
  dh: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 },
  dhTitle: { color: C.ink, fontSize: 19, fontWeight: '700' },
  dhDate: { color: C.soft, fontSize: 15, fontWeight: '400' },
  dt: { color: C.sky, fontSize: 20, fontWeight: '700' },
  dtZero: { color: C.zero, fontSize: 15 },
  g: { flexDirection: 'row', gap: 8 },
  field: { gap: 4 },
  label: { color: C.soft, fontSize: 13 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.field, paddingHorizontal: 10, fontSize: 16, color: C.ink },
  hint: { color: C.sky, fontSize: 13, marginTop: 6 },
  hintBad: { color: C.pink, fontSize: 13, marginTop: 6 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  act: { minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, justifyContent: 'center' },
  actTxt: { color: C.ink, fontSize: 14 },
  send: { backgroundColor: C.sky, paddingTop: 26, paddingBottom: 30, marginTop: 6 },
  sendH: { color: C.bg, fontSize: 30, fontWeight: '700', marginBottom: 6 },
  sendP: { color: C.bg, fontSize: 16, marginBottom: 14 },
  pre: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 14 },
  preTxt: { color: C.bg, fontSize: 13, lineHeight: 20, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sendBtn: { backgroundColor: C.bg, borderRadius: 12, minHeight: 48, paddingHorizontal: 18, justifyContent: 'center' },
  sendBtnTxt: { color: '#fff', fontWeight: '600', fontSize: 16 },
  sendNote: { color: C.bg, fontSize: 14, marginTop: 10 },
  month: { paddingBottom: 28, borderBottomWidth: 1, borderColor: C.line },
  mgridWide: { flexDirection: 'row', gap: 40 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderColor: C.line },
  payV: { color: C.ink, fontWeight: '600', fontSize: 16 },
  payTot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.card, borderRadius: 12, padding: 14, marginTop: 10 },
  payTotK: { color: C.ink, fontWeight: '600', fontSize: 16 },
  payTotV: { color: C.sky, fontWeight: '700', fontSize: 24 },
  note: { color: C.mute, fontSize: 13, marginTop: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  lbl: { color: C.ink, fontWeight: '600' },
  lblSub: { color: C.soft, fontSize: 12 },
  track: { flex: 1, height: 10, borderRadius: 6, backgroundColor: C.field, flexDirection: 'row', overflow: 'hidden' },
  val: { width: 56, textAlign: 'right', color: C.sky, fontWeight: '700' },
  ghost: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ghostTxt: { color: C.ink, fontWeight: '600' },
  details: { borderBottomWidth: 1, borderColor: C.line, paddingTop: 4, paddingBottom: 12 },
  summary: { minHeight: 44, justifyContent: 'center' },
  summaryTxt: { color: C.ink, fontSize: 18, fontWeight: '600' },
});
