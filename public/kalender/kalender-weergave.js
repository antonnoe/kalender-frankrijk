/*
 * Kalender Frankrijk, /kalender: zuivere rekenfuncties zonder DOM.
 * Eén bestand voor zowel de pagina (als ES-module in de browser) als de tests
 * (`node --test`), zodat er geen tweede versie van deze regels bestaat.
 * Alle datums zijn tekst JJJJ-MM-DD en worden in UTC berekend, zodat zomertijd niets verstoort.
 */

import { DEPARTEMENTEN } from './departementen.js';

export function pad(n) { return (n < 10 ? '0' : '') + n; }
export function maakIso(j, m, d) { return j + '-' + pad(m) + '-' + pad(d); }
export function lees(iso) { return { j: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) }; }
export function utc(iso) { const x = lees(iso); return Date.UTC(x.j, x.m - 1, x.d); }
export function plus(iso, n) {
  const t = new Date(utc(iso) + n * 86400000);
  return maakIso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
/** Maandag = 0 tot en met zondag = 6. */
export function weekdag(iso) { return (new Date(utc(iso)).getUTCDay() + 6) % 7; }
export function weekStart(iso) { return plus(iso, -weekdag(iso)); }
export function weekEind(iso) { return plus(weekStart(iso), 6); }
export function maandStart(iso) { return iso.slice(0, 8) + '01'; }
export function maandEind(iso) {
  const x = lees(iso);
  return maakIso(x.j, x.m, new Date(Date.UTC(x.j, x.m, 0)).getUTCDate());
}
export function verschuifMaand(iso, n) {
  const x = lees(iso);
  const t = new Date(Date.UTC(x.j, x.m - 1 + n, 1));
  return maakIso(t.getUTCFullYear(), t.getUTCMonth() + 1, 1);
}
export function vandaagParijs() {
  try {
    const t = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  } catch { /* terugval hieronder */ }
  const n = new Date();
  return maakIso(n.getFullYear(), n.getMonth() + 1, n.getDate());
}

/**
 * De dag uit het adres (?dag=JJJJ-MM-DD), bijvoorbeeld vanaf de dagbanner van Nederlanders.fr. Alleen een echte datum
 * van vorig jaar tot en met tien jaar vooruit (zo ver reikt de kalender); al het andere geeft null: gewoon openen.
 */
export function leesDagParam(zoek, vandaag) {
  const dag = new URLSearchParams(zoek || '').get('dag');
  if (!dag || !/^\d{4}-\d{2}-\d{2}$/.test(dag) || plus(dag, 0) !== dag) return null;
  const verschil = lees(dag).j - lees(vandaag).j;
  return verschil >= -1 && verschil <= 10 ? dag : null;
}

/**
 * De dagen van een maandoverzicht: hele weken (maandag tot en met zondag) die samen de
 * maand van `iso` dekken. Elke dag heeft `inMaand` (voor de opmaak van dagen buiten de maand).
 * Altijd een veelvoud van 7 dagen, meestal 35 of 42.
 */
export function maandDagen(iso) {
  const start = weekStart(maandStart(iso));
  const eind = weekEind(maandEind(iso));
  const maandNr = lees(maandStart(iso)).m;
  const dagen = [];
  for (let d = start; d <= eind; d = plus(d, 1)) {
    dagen.push({ datum: d, inMaand: lees(d).m === maandNr });
  }
  return dagen;
}

/** De zeven dagen (maandag tot en met zondag) van de week van `iso`. */
export function weekDagen(iso) {
  const start = weekStart(iso);
  const dagen = [];
  for (let i = 0; i < 7; i++) dagen.push({ datum: plus(start, i), inMaand: true });
  return dagen;
}

/** De gekozen rubrieken als lijst (een tekst geeft één rubriek, leeg of ontbrekend betekent "Alles"). */
function alsLijst(rubriek) {
  if (Array.isArray(rubriek)) return rubriek.filter(Boolean);
  return rubriek ? [rubriek] : [];
}

/** Items (of kalenderregels {item, vk}) die bij de gekozen rubriek(en) horen; een lege of ontbrekende keuze laat alles staan. */
export function filterPerRubriek(items, rubriek) {
  const aan = alsLijst(rubriek);
  if (!aan.length) return items.slice();
  return items.filter((item) => item && (aan.includes(item.rubriek) || (item.item && aan.includes(item.item.rubriek))));
}

/**
 * Schakelaar van de rubriekknoppen. `aan` is de lijst van aangezette rubrieken (leeg is "Alles").
 * Een klik op "Alles" (id leeg) zet alles aan; een klik op een rubriek terwijl "Alles" aan staat toont alleen die rubriek;
 * verdere klikken zetten een rubriek erbij of eraf; blijft er niets over, dan is het weer "Alles".
 */
export function schakelRubriek(aan, id) {
  if (!id) return [];
  const lijst = alsLijst(aan);
  return lijst.includes(id) ? lijst.filter((x) => x !== id) : lijst.concat(id);
}

/**
 * Smal of breed, en de schaal. Smal is: het venster is smaller dan 700 px, of het apparaat is een telefoon
 * (screen.width onder 700) terwijl het venster breed is (meer dan anderhalf keer screen.width), zoals een iframe in een
 * pagina zonder viewport-instelling. In dat tweede geval is de schaal innerWidth gedeeld door screen.width, anders 1.
 */
export function bepaalWeergave(innerWidth, schermBreedte) {
  const iw = Number(innerWidth) || 0;
  const sw = Number(schermBreedte) || 0;
  if (iw > 0 && iw < 700) return { smal: true, schaal: 1 };
  if (sw > 0 && sw < 700 && iw > 1.5 * sw) return { smal: true, schaal: iw / sw };
  return { smal: false, schaal: 1 };
}

/** Index van de dag in `dagen` waarna het detailpaneel komt: de laatste cel van de weekrij van `gekozen`; -1 zonder gekozen dag of als die niet in het rooster staat. */
export function paneelNaIndex(dagen, gekozen) {
  if (!gekozen) return -1;
  const i = dagen.findIndex((d) => d.datum === gekozen);
  return i < 0 ? -1 : Math.floor(i / 7) * 7 + 6;
}

/** Welke rubrieken hebben minstens één item in `perDag` (object datum naar lijst van {item})? Geeft {rubriekId: true}. */
export function rubriekenMetItems(perDag) {
  const heeft = {};
  Object.keys(perDag || {}).forEach((d) => (perDag[d] || []).forEach((e) => { if (e && e.item && e.item.rubriek) heeft[e.item.rubriek] = true; }));
  return heeft;
}

/** De datums (in gegeven volgorde) die na het rubriekfilter minstens één item hebben: de lijst per dag voor een maand. */
export function dagenMetItems(datums, perDag, rubriek, filter = filterPerRubriek) {
  return datums.filter((d) => filter((perDag && perDag[d]) || [], rubriek).length > 0);
}

/** Volgorde binnen een dag: tijd, dan titel. */
export function vergelijk(a, b) {
  const ta = a.item.tijd || ''; const tb = b.item.tijd || '';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return String(a.item.titel).localeCompare(String(b.item.titel), 'nl');
}

/**
 * Het dagblok van één dag: `vandaag` is wat die dag begint (of erop valt), `looptOok` zijn perioden die al liepen en die dag
 * nog lopen. Elk onderwerp één keer (zelfde item, of zelfde titel, tijd en gebied); wat vandaag begint gaat voor.
 */
export function dagInhoud(items, dag) {
  const begint = []; const loopt = [];
  items.forEach((item) => (item.voorkomens || []).forEach((vk) => {
    if (vk.van === dag) begint.push({ item, vk });
    else if (vk.van < dag && vk.tot >= dag) loopt.push({ item, vk, loopt: true });
  }));
  const gezien = new Set();
  const eenKeer = (e) => {
    const sleutels = ['id:' + e.item.id, 'titel:' + [e.item.titel, e.item.tijd || '', e.item.gebied || ''].join('|').toLowerCase()];
    if (sleutels.some((k) => gezien.has(k))) return false;
    sleutels.forEach((k) => gezien.add(k));
    return true;
  };
  return { vandaag: begint.sort(vergelijk).filter(eenKeer), looptOok: loopt.sort(vergelijk).filter(eenKeer) };
}

// Linktekst voor "Lees meer": nooit een vercel.app-adres als tekst (besluit 16-11-2026).
export const VERCEL_NAMEN = {
  'moestuin-fr.vercel.app': 'de moestuintool',
  'kalender-frankrijk.vercel.app': 'Kalender Frankrijk',
};
export function hostVanUrl(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return String(u); } }
export function leesMeerTekst(u) {
  const host = hostVanUrl(u).toLowerCase();
  if (!host.endsWith('.vercel.app')) return 'Lees meer op ' + hostVanUrl(u) + ' ↗';
  const naam = VERCEL_NAMEN[host];
  return naam ? 'Lees meer op ' + naam + ' ↗' : 'Lees meer ↗';
}

/* ---------- Mijn omgeving ----------
 * De bezoeker kiest een gemeente (Franse postcode of plaatsnaam, opgezocht bij geo.api.gouv.fr). Alleen in het geheugen
 * van de open pagina. De afstandsstraal raakt alleen uitjes met een plek (verenigingen, buiten, tradities); landelijke,
 * Nederlandse en grensoverschrijdende verplichtingen blijven altijd zichtbaar. Een departementsmiddelpunt is geen
 * plek van een evenement: daarom nooit een kilometergetal bij een item, alleen "in jouw departement" of "in de buurt".
 */
export const STRALEN = [25, 50, 100];
const UITJES = ['verenigingen', 'buiten', 'genieten'];
export const DEP_MARGE = 45;
const ONLINE = /\b(online|google meet|zoom|webinar|teams)\b|meet\.google\.com|zoom\.us/i;

/** Afstand hemelsbreed in km tussen twee [lat, lon]. */
export function afstandKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r; const dLon = (b[1] - a[1]) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Departementsnummers van een item, of [] als de plek onbekend is. */
export function itemDepartementen(item) {
  const g = Array.isArray(item.gebied) ? item.gebied : [];
  const deps = g.filter((x) => /^(\d{2,3}|2[AB])$/.test(String(x))).map(String);
  if (deps.length) return deps;
  return Array.isArray(item.werkgebied) ? item.werkgebied.map(String) : [];
}

/**
 * Leesbare tekst voor het gebied in de metaregel, alleen weergave: een departementsnummer
 * wordt "Côte-d'Or (21)", een onbekend nummer of andere tekst blijft zoals het is.
 */
export function depNaam(waarde) {
  const t = String(waarde ?? '').trim();
  const naam = Object.prototype.hasOwnProperty.call(DEPARTEMENTEN, t) ? DEPARTEMENTEN[t] : null;
  return naam ? `${naam} (${t})` : t;
}

export function gebiedWeergave(gebied) {
  const lijst = Array.isArray(gebied) ? gebied : [gebied];
  const t = lijst.map(depNaam).filter(Boolean).join(', ');
  return t || 'heel Frankrijk';
}

export function isOnline(item) { return ONLINE.test(`${item.titel ?? ''} ${item.tekst ?? ''} ${item.link ?? ''}`); }

/**
 * Hoort een item bij de gekozen omgeving? `keuze` = {dep, centrum: [lat, lon], straal} of null (Heel Frankrijk).
 * `centra` = {dep: [lat, lon]} (middelpunten, alleen om buurdepartementen te schatten). Geeft {toon, label}.
 */
export function regioOordeel(item, keuze, centra = {}) {
  if (!keuze) return { toon: true, label: null };
  if (isOnline(item)) return { toon: true, label: 'Online' };
  const deps = itemDepartementen(item);
  const uitje = UITJES.includes(item.rubriek);
  if (!deps.length) {
    // een uitje zonder bekende plek staat alleen onder Heel Frankrijk; al het andere is landelijk en blijft
    const verenigingZonderPlek = item.herkomst === 'verenigingen' || item.rubriek === 'verenigingen';
    return verenigingZonderPlek ? { toon: false, label: null } : { toon: true, label: null };
  }
  if (deps.includes(keuze.dep)) return { toon: true, label: uitje ? 'In jouw departement' : 'Geldt in jouw departement' };
  if (!uitje) return { toon: true, label: null }; // een regel met een eigen gebied verbergen we nooit
  // Van een uitje kennen we alleen het departement. Het middelpunt van een departement ligt vaak 40 tot 60 km van de rand;
  // daarom telt een buurdepartement mee als zijn middelpunt binnen straal + DEP_MARGE ligt. Een schatting, geen afstand.
  const straal = keuze.straal || 50;
  const buur = keuze.centrum && deps.some((d) => centra[d] && afstandKm(keuze.centrum, centra[d]) <= straal + DEP_MARGE);
  return buur ? { toon: true, label: 'In een buurdepartement' } : { toon: false, label: null };
}

/** Departement uit een gemeente van geo.api.gouv.fr: de officiële code, nooit de eerste cijfers van de postcode. */
export function gemeenteKeuze(g, postcode) {
  if (!g || !g.code || !g.codeDepartement) return null;
  const c = g.centre && Array.isArray(g.centre.coordinates) ? [g.centre.coordinates[1], g.centre.coordinates[0]] : null;
  return {
    naam: String(g.nom), insee: String(g.code), dep: String(g.codeDepartement), regio: g.region && g.region.nom ? String(g.region.nom) : null,
    depNaam: g.departement && g.departement.nom ? String(g.departement.nom) : null, postcode: postcode ? String(postcode) : null, centrum: c,
  };
}

/** Wat de bezoeker intypte: een postcode (5 cijfers, voorloopnul blijft) of een plaatsnaam. */
export function omgevingVraag(invoer) {
  const t = String(invoer ?? '').trim();
  if (/^\d{5}$/.test(t)) return { soort: 'postcode', waarde: t };
  if (t.length >= 2 && t.length <= 60 && /^[\p{L}' -]+$/u.test(t)) return { soort: 'naam', waarde: t };
  return null;
}
