// Dagverhalen ("Vandaag in Frankrijk"): de redactionele laag van de kalender.
// Eén bestand per maand in data/verhalen/JJJJ-MM.yaml. Een verhaal is GEEN agenda-afspraak: het komt nooit in een
// iCal-feed, de nieuwsbrief of de items-API. Iets wat je echt kunt bezoeken, staat als gewoon item in data/rubrieken/
// en het verhaal verwijst daarnaar met `items`. Formaat en regels: docs/KALENDER-REDACTIONELE-INTERFACE-V1.md.
//
// Twee soorten controle, bewust gescheiden:
//   - technisch (deze module, scripts/controleer-verhalen.js): vorm, datums, velden, dubbelen, verwijzingen;
//   - inhoudelijk: alleen een mens of een tweede controleur kan dat; het veld status zegt of dat is gebeurd.
// Een verhaal met status concept is technisch geldig maar komt nooit op de openbare kalender.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { leesBlokken } from './yamlladen.js';
import { leesIso } from './datum.js';
import { controleerGebied, LANG_STREEPJE } from './model.js';

export const CATEGORIEEN = [
  'geschiedenis', 'revolutie', 'geboortedag', 'sterfdag', 'herdenking', 'nederlandse-sporen', 'belgische-sporen',
  'streektraditie', 'taal-en-gebruiken', 'gastronomie-en-wijn', 'kunst', 'literatuur', 'film', 'muziek',
  'wetenschap-en-techniek', 'natuur-en-seizoenen', 'jubileum', 'wetenswaardigheid', 'uitstapje',
];
export const STATUSSEN_VERHAAL = ['concept', 'gecontroleerd', 'afgekeurd'];
const VELDEN = [
  'id', 'datum', 'jaarlijks', 'categorie', 'kop', 'opening', 'tekst', 'primair', 'banner', 'items', 'gebied', 'plaats',
  'jaartal', 'bronnen', 'status', 'gecontroleerd_op', 'gecontroleerd_door', 'vervolg', 'opmerking', 'vervangt',
];
const VERPLICHT = ['id', 'categorie', 'kop', 'opening', 'tekst', 'bronnen', 'status'];
export const MAX = { kop: 90, opening: 220, tekstTekens: 1500, tekstWoordenMin: 40, tekstWoordenMax: 220, vervolgTekst: 120 };
// Woorden die een historisch feit tot een afspraak zouden maken; een verhaal belooft geen bezoek of tijd.
const AFSPRAAK_WOORDEN = /\b(om \d{1,2}[.:]\d{2} uur|aanvang|inschrijven|kaartjes kopen|reserveer nu)\b/i;
const ID_VORM = /^verhaal-(\d{4}-\d{2}-\d{2}|jaarlijks-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const URL = /^https:\/\/[^\s<>"]+$/;
const woorden = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;

/** De datum waarop een verhaal in `jaar` valt (jaarlijks 02-29 alleen in een schrikkeljaar). */
export function datumInJaar(v, jaar) {
  if (v.datum) return v.datum.startsWith(String(jaar)) ? v.datum : null;
  if (v.jaarlijks) { const iso = `${jaar}-${v.jaarlijks}`; return leesIso(iso) ? iso : null; }
  return null;
}

/**
 * Controleert één verhaal (technisch). `ctx`: {bestand, lijn, bekendeIds, itemIds (Set|null), banners (object|null),
 * beelden (Set|null), maand ('JJJJ-MM' uit de bestandsnaam)}. Geeft {fouten, waarschuwingen, verhaal}.
 */
export function valideerVerhaal(raw, ctx = {}) {
  const { bestand = '?', lijn = () => 1, bekendeIds = new Set(), itemIds = null, banners = null, beelden = null, maand = null } = ctx;
  const fouten = []; const waarschuwingen = [];
  const f = (veld, t) => fouten.push(`${bestand} regel ${lijn(veld)}: ${t}`);
  const w = (veld, t) => waarschuwingen.push(`${bestand} regel ${lijn(veld)}: ${t}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { f(null, 'een verhaal moet een blok met velden zijn'); return { fouten, waarschuwingen, verhaal: null }; }
  for (const k of Object.keys(raw)) if (!VELDEN.includes(k)) f(k, `onbekend veld "${k}"`);
  for (const k of VERPLICHT) if (raw[k] == null || raw[k] === '') f(k, `verplicht veld "${k}" ontbreekt`);
  if (fouten.length) return { fouten, waarschuwingen, verhaal: null };

  const id = String(raw.id);
  if (!ID_VORM.test(id)) f('id', `id "${id}" heeft niet de vorm verhaal-JJJJ-MM-DD-onderwerp of verhaal-jaarlijks-MM-DD-onderwerp (kleine letters, cijfers, streepjes)`);
  if (bekendeIds.has(id)) f('id', `id "${id}" komt al eerder voor; elk id is uniek en verandert nooit`);

  // datum of jaarlijks, precies één
  const datum = raw.datum != null ? String(raw.datum instanceof Date ? raw.datum.toISOString().slice(0, 10) : raw.datum) : null;
  const jaarlijks = raw.jaarlijks != null ? String(raw.jaarlijks) : null;
  if (!!datum === !!jaarlijks) f('datum', 'gebruik precies één van datum (JJJJ-MM-DD) of jaarlijks (MM-DD)');
  if (datum && !leesIso(datum)) f('datum', `datum "${datum}" bestaat niet (vorm JJJJ-MM-DD)`);
  if (jaarlijks && (!/^\d{2}-\d{2}$/.test(jaarlijks) || !leesIso(`2028-${jaarlijks}`))) f('jaarlijks', `jaarlijks "${jaarlijks}" moet MM-DD zijn en een echte dag`);
  const dagDeel = datum ?? (jaarlijks ? `jaarlijks-${jaarlijks}` : '');
  if (dagDeel && !id.startsWith(`verhaal-${dagDeel}-`)) f('id', `id moet beginnen met verhaal-${dagDeel}- zodat datum en id altijd bij elkaar passen`);
  if (maand && datum && datum.slice(0, 7) !== maand) f('datum', `datum ${datum} hoort niet in bestand ${maand}.yaml`);
  if (maand && jaarlijks && jaarlijks.slice(0, 2) !== maand.slice(5, 7)) f('jaarlijks', `jaarlijks ${jaarlijks} hoort niet in bestand ${maand}.yaml`);

  const categorie = String(raw.categorie);
  if (!CATEGORIEEN.includes(categorie)) f('categorie', `categorie "${categorie}" kan niet; kies uit ${CATEGORIEEN.join(', ')}`);

  const kop = String(raw.kop).trim(); const opening = String(raw.opening).trim(); const tekst = String(raw.tekst).trim();
  if (kop.length > MAX.kop) f('kop', `kop is ${kop.length} tekens; hooguit ${MAX.kop}`);
  if (opening.length > MAX.opening) f('opening', `opening is ${opening.length} tekens; hooguit ${MAX.opening}`);
  if (tekst.length > MAX.tekstTekens) f('tekst', `tekst is ${tekst.length} tekens; hooguit ${MAX.tekstTekens}`);
  const n = woorden(tekst);
  if (n < MAX.tekstWoordenMin) w('tekst', `tekst heeft maar ${n} woorden (richtlijn 80 tot 150)`);
  if (n > MAX.tekstWoordenMax) f('tekst', `tekst heeft ${n} woorden; hooguit ${MAX.tekstWoordenMax} (richtlijn 80 tot 150)`);
  for (const [veld, t] of [['kop', kop], ['opening', opening], ['tekst', tekst]]) {
    if (LANG_STREEPJE.test(t)) f(veld, `lang streepje in ${veld}: gebruik een komma`);
    if (/<[a-z/][^>]*>/i.test(t)) f(veld, `${veld} bevat HTML; gebruik gewone tekst (een witregel is een nieuwe alinea)`);
    if (/\bu\b|\buw\b/i.test(t)) w(veld, `${veld} lijkt u of uw te gebruiken; schrijf in de je-vorm`);
  }
  if (tekst.startsWith(opening.slice(0, 40)) && opening.length > 40) w('tekst', 'tekst begint met dezelfde zin als de opening; de opening staat er al boven');
  if (AFSPRAAK_WOORDEN.test(tekst)) w('tekst', 'tekst klinkt als een afspraak (tijd, inschrijven, kaartjes); een bezoekbare activiteit hoort als item in data/rubrieken met een eigen bron');

  const primair = raw.primair == null ? true : raw.primair === true || ['ja', 'true'].includes(String(raw.primair).toLowerCase());

  // bronnen
  const bronnen = Array.isArray(raw.bronnen) ? raw.bronnen : [];
  if (!bronnen.length) f('bronnen', 'minstens één bron met houder en https-adres');
  bronnen.forEach((b, i) => {
    if (!b || typeof b !== 'object') { f('bronnen', `bron ${i + 1} moet velden hebben (houder, url, geraadpleegd)`); return; }
    if (!b.houder) f('bronnen', `bron ${i + 1}: houder ontbreekt (wie publiceert dit, bijvoorbeeld BnF of Ville de Lyon)`);
    if (!URL.test(String(b.url ?? ''))) f('bronnen', `bron ${i + 1}: url moet een volledig https-adres zijn`);
    const g = b.geraadpleegd instanceof Date ? b.geraadpleegd.toISOString().slice(0, 10) : String(b.geraadpleegd ?? '');
    if (!leesIso(g)) f('bronnen', `bron ${i + 1}: geraadpleegd moet een datum JJJJ-MM-DD zijn (de dag dat de bron echt is gelezen)`);
    for (const k of Object.keys(b)) if (!['houder', 'url', 'titel', 'geraadpleegd', 'gewijzigd', 'jaar'].includes(k)) f('bronnen', `bron ${i + 1}: onbekend veld "${k}"`);
  });

  // status en controle
  const status = String(raw.status);
  if (!STATUSSEN_VERHAAL.includes(status)) f('status', `status "${status}" kan niet; kies uit ${STATUSSEN_VERHAAL.join(', ')}`);
  const gOp = raw.gecontroleerd_op instanceof Date ? raw.gecontroleerd_op.toISOString().slice(0, 10) : raw.gecontroleerd_op ? String(raw.gecontroleerd_op) : null;
  if (status === 'gecontroleerd') {
    if (!gOp || !leesIso(gOp)) f('gecontroleerd_op', 'status gecontroleerd vraagt gecontroleerd_op (JJJJ-MM-DD)');
    if (!raw.gecontroleerd_door) f('gecontroleerd_door', 'status gecontroleerd vraagt gecontroleerd_door (een rol, geen persoonsnaam, bijvoorbeeld "eindredactie")');
  } else if (gOp) f('gecontroleerd_op', `gecontroleerd_op staat ingevuld maar status is "${status}": dat spreekt elkaar tegen`);

  // gebied en plaats
  const gebied = raw.gebied ?? 'heel Frankrijk';
  const gfout = controleerGebied(gebied);
  if (gfout) f('gebied', gfout);
  let plaats = null;
  if (raw.plaats != null) {
    const p = raw.plaats;
    if (typeof p !== 'object' || !p.naam) f('plaats', 'plaats heeft minstens naam (gemeente of plek)');
    else {
      if (p.insee != null && !/^(\d{5}|2[AB]\d{3})$/.test(String(p.insee))) f('plaats', `insee "${p.insee}" is geen INSEE-gemeentecode (5 tekens, Corsica 2A of 2B)`);
      if ((p.lat != null) !== (p.lon != null)) f('plaats', 'lat en lon horen samen');
      if (p.lat != null && !(Number(p.lat) >= -90 && Number(p.lat) <= 90 && Number(p.lon) >= -180 && Number(p.lon) <= 180)) f('plaats', 'lat en lon zijn geen geldige coördinaten');
      plaats = { naam: String(p.naam), insee: p.insee != null ? String(p.insee) : null, lat: p.lat != null ? Number(p.lat) : null, lon: p.lon != null ? Number(p.lon) : null };
    }
  }

  // koppelingen
  const banner = raw.banner != null ? String(raw.banner) : null;
  if (banner && beelden && !beelden.has(banner)) f('banner', `illustratie "${banner}" bestaat niet in de dagbanners (public/dagbanners/${banner}.svg)`);
  if (banners && datum && primair) {
    const b = banners[datum];
    if (b && banner && b.beeld !== banner) w('banner', `de dagbanner van ${datum} gebruikt "${b.beeld}", dit verhaal "${banner}"`);
  }
  const items = Array.isArray(raw.items) ? raw.items.map(String) : raw.items != null ? [String(raw.items)] : [];
  if (itemIds) for (const i of items) if (!itemIds.has(i)) f('items', `kalenderitem "${i}" bestaat niet`);

  const jaartal = raw.jaartal != null ? Number(raw.jaartal) : null;
  if (raw.jaartal != null && !Number.isInteger(jaartal)) f('jaartal', 'jaartal is een heel getal (het jaar van de gebeurtenis)');
  if (jaartal != null && datum && jaartal > Number(datum.slice(0, 4))) f('jaartal', `jaartal ${jaartal} ligt na de datum van het verhaal`);

  let vervolg = null;
  if (raw.vervolg != null) {
    if (!raw.vervolg.tekst || !URL.test(String(raw.vervolg.url ?? ''))) f('vervolg', 'vervolg heeft tekst en een https-url');
    else if (String(raw.vervolg.tekst).length > MAX.vervolgTekst) f('vervolg', `vervolg.tekst hooguit ${MAX.vervolgTekst} tekens`);
    else vervolg = { tekst: String(raw.vervolg.tekst), url: String(raw.vervolg.url) };
  }
  if (raw.vervangt != null && !ID_VORM.test(String(raw.vervangt))) f('vervangt', 'vervangt is het id van het verhaal dat dit verhaal vervangt');

  if (fouten.length) return { fouten, waarschuwingen, verhaal: null };
  return {
    fouten, waarschuwingen,
    verhaal: {
      id, datum, jaarlijks, categorie, kop, opening, tekst, primair, banner, items, gebied, plaats, jaartal,
      bronnen: bronnen.map((b) => ({ houder: String(b.houder), url: String(b.url), titel: b.titel ? String(b.titel) : null, geraadpleegd: b.geraadpleegd instanceof Date ? b.geraadpleegd.toISOString().slice(0, 10) : String(b.geraadpleegd), gewijzigd: b.gewijzigd ? String(b.gewijzigd instanceof Date ? b.gewijzigd.toISOString().slice(0, 10) : b.gewijzigd) : null })),
      status, gecontroleerd_op: gOp, gecontroleerd_door: raw.gecontroleerd_door ? String(raw.gecontroleerd_door) : null,
      vervolg, vervangt: raw.vervangt ? String(raw.vervangt) : null,
    },
  };
}

/** Leest alle maandbestanden. Geeft {verhalen, fouten, waarschuwingen}. */
export function laadVerhalen(root, ctx = {}) {
  const map = join(root, 'data', 'verhalen');
  const fouten = []; const waarschuwingen = []; const verhalen = [];
  if (!existsSync(map)) return { verhalen, fouten, waarschuwingen };
  const bekendeIds = new Set();
  const bestanden = readdirSync(map).filter((f) => /\.ya?ml$/.test(f)).sort();
  for (const b of bestanden) {
    const maand = /^(\d{4}-\d{2}|jaarlijks-\d{2})\.ya?ml$/.exec(b)?.[1];
    if (!maand) { fouten.push(`${b}: bestandsnaam moet JJJJ-MM.yaml zijn (of jaarlijks-MM.yaml voor verhalen die elk jaar terugkomen)`); continue; }
    const { blokken, fouten: syntax } = leesBlokken(readFileSync(join(map, b), 'utf8'), b);
    fouten.push(...syntax);
    for (const { ruw, lijn } of blokken) {
      const r = valideerVerhaal(ruw, { ...ctx, bestand: b, lijn, bekendeIds, maand: maand.startsWith('jaarlijks') ? `0000-${maand.slice(10)}` : maand });
      fouten.push(...r.fouten); waarschuwingen.push(...r.waarschuwingen);
      if (r.verhaal) { bekendeIds.add(r.verhaal.id); verhalen.push(r.verhaal); }
    }
  }
  // per dag hooguit één primair verhaal; een vervangen verhaal verdwijnt
  const vervangen = new Set(verhalen.filter((v) => v.vervangt).map((v) => v.vervangt));
  const perDag = new Map();
  for (const v of verhalen) {
    if (!v.primair || v.status === 'afgekeurd' || vervangen.has(v.id)) continue;
    const sleutel = v.datum ?? `jaarlijks-${v.jaarlijks}`;
    if (perDag.has(sleutel)) fouten.push(`twee primaire verhalen op ${sleutel}: ${perDag.get(sleutel)} en ${v.id}; zet bij één primair: nee`);
    else perDag.set(sleutel, v.id);
  }
  return { verhalen: verhalen.filter((v) => !vervangen.has(v.id)), fouten, waarschuwingen };
}

/**
 * De verhalen van één dag voor bezoekers: alleen status gecontroleerd. Een vaste datum gaat voor een jaarlijks verhaal.
 * Geeft {primair, ook} (primair kan null zijn).
 */
export function verhalenVoorDag(verhalen, datum, { concept = false } = {}) {
  const jaar = Number(datum.slice(0, 4));
  const zichtbaar = verhalen.filter((v) => (concept ? v.status !== 'afgekeurd' : v.status === 'gecontroleerd') && datumInJaar(v, jaar) === datum);
  const vast = zichtbaar.filter((v) => v.datum);
  const lijst = [...vast, ...zichtbaar.filter((v) => !v.datum)];
  const primair = lijst.find((v) => v.primair) ?? null;
  return { primair, ook: lijst.filter((v) => v !== primair) };
}

/** Publieke vorm: zonder interne velden. */
export function publiekVerhaal(v, datum) {
  if (!v) return null;
  return {
    id: v.id, datum, categorie: v.categorie, kop: v.kop, opening: v.opening, tekst: v.tekst, banner: v.banner, items: v.items,
    gebied: v.gebied, plaats: v.plaats ? { naam: v.plaats.naam } : null, jaartal: v.jaartal, vervolg: v.vervolg,
    bronnen: v.bronnen.map((b) => ({ houder: b.houder, url: b.url, titel: b.titel, geraadpleegd: b.geraadpleegd })),
    gecontroleerd_op: v.gecontroleerd_op,
  };
}

