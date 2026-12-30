// Laadt alle data van schijf: de eigen rubrieken, de verrijkte fiscale feeds en de ingelezen bronnen.
// Er is geen database; alles wat hier gebeurt kan zonder netwerk.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { laadRubriekBestand } from './yamlladen.js';
import { laadVerrijking } from './verrijking.js';
import {
  fiscaleItems, feestdagItems, googleItems, schoolvakantieItems, verenigingItems, cafeJeudiItem, cafeJeudiBijzonder,
} from './bronnen.js';
import { berekendeItems, vulFeestdagenAan, JAREN_VOORUIT, EERSTE_BEREKENDE_JAAR } from './berekend.js';
import { vandaagParijs, weekdag } from './datum.js';
import { RUBRIEK_IDS } from './model.js';
import { laadNaamdagen } from './naamdag.js';
import { ontdubbel, naamVerenigingBijGelijkeTitel } from './ontdubbel.js';

// De map met data/. Op Vercel staat die naast de functies; lokaal naast lib/.
const kandidaten = [join(dirname(fileURLToPath(import.meta.url)), '..'), process.cwd()];
export const ROOT = kandidaten.find((k) => existsSync(join(k, 'data', 'rubrieken'))) ?? kandidaten[0];

// Terugval als de kopie van de banner van nlfr-menu nooit is opgehaald: elke donderdag 18.00 tot 19.30.
export const STANDAARD_BANNER = { aan: true, aanTot: null, datum: null, volgende: null, wekelijks: { weekdag: 4, begin: '18:00', eind: '19:30' }, overslaan: [], knop: null };

const lees = (pad) => (existsSync(pad) ? readFileSync(pad, 'utf8') : null);

/**
 * Laadt alles. `root` kan een andere map zijn (voor tests met fixtures); `bron` een andere map met ingelezen bronnen
 * (voor tests op de echte rubrieken met een vaste kopie van de bronnen).
 * Geeft {items, banner, status, fouten, waarschuwingen, tellingen}.
 */
export function laadAlles(root = ROOT, { vandaag = null, bron = join(root, 'data', 'bron') } = {}) {
  const fouten = [];
  const waarschuwingen = [];
  const bekendeIds = new Set();
  const items = [];
  const tellingen = { fiscaal: {} };
  const ditJaar = Number((vandaag ?? vandaagParijs()).slice(0, 4));
  const totJaar = ditJaar + JAREN_VOORUIT;

  // 1. eigen rubrieken
  const rubriekMap = join(root, 'data', 'rubrieken');
  const bestanden = existsSync(rubriekMap) ? readdirSync(rubriekMap).filter((f) => /\.ya?ml$/.test(f)).sort() : [];
  for (const b of bestanden) {
    const r = laadRubriekBestand(join(rubriekMap, b), { bekendeIds, vandaag });
    fouten.push(...r.fouten);
    waarschuwingen.push(...r.waarschuwingen);
    items.push(...r.items);
  }

  // 2. ingelezen bronnen
  const statusTekst = lees(join(bron, 'status.json'));
  const status = statusTekst ? JSON.parse(statusTekst) : {};
  const datumVan = (sleutel) => status[sleutel]?.laatst_geslaagd ?? '2026-01-01';

  const verrijking = laadVerrijking(join(root, 'data', 'verrijking-fiscaal.yaml'));
  fouten.push(...verrijking.fouten);

  const voegToe = (lijst, naam) => {
    for (const it of lijst) {
      if (bekendeIds.has(it.id)) { waarschuwingen.push(`${naam}: id ${it.id} komt twee keer voor, de tweede wordt overgeslagen`); continue; }
      bekendeIds.add(it.id);
      items.push(it);
    }
  };

  for (const feed of ['particulier', 'professionnel', 'nederland']) {
    const t = lees(join(bron, `fiscaal-${feed}.ics`));
    if (!t) { waarschuwingen.push(`fiscaal-${feed}.ics ontbreekt in data/bron`); continue; }
    const r = fiscaleItems(feed, t, verrijking);
    tellingen.fiscaal[feed] = { ingelezen: r.ingelezen, samengevoegd: r.samengevoegd, items: r.items.length };
    voegToe(r.items, `fiscaal-${feed}`);
  }

  const feest = lees(join(bron, 'feestdagen.json'));
  let feestdatums = new Set();
  if (feest) {
    const data = vulFeestdagenAan(JSON.parse(feest), ditJaar, totJaar); // jaren die de bron nog niet heeft, worden berekend
    const lijst = feestdagItems(data, datumVan('feestdagen'));
    feestdatums = new Set(lijst.filter((i) => i.gebied === 'heel Frankrijk').map((i) => i.wanneer.datum));
    voegToe(lijst, 'feestdagen');
  }
  if (feest) voegToe(berekendeItems(Math.max(EERSTE_BEREKENDE_JAAR, ditJaar - 1), totJaar, bekendeIds), 'berekend');
  const gfr = lees(join(bron, 'google-fr.ics'));
  if (gfr) voegToe(googleItems('fr', gfr, { bekendeFeestdagen: feestdatums, gecontroleerd: datumVan('google-fr'), tot: `${totJaar}-12-31` }), 'google-fr');
  const gnl = lees(join(bron, 'google-nl.ics'));
  // Google zet Koningsdag ook op zondag 27 april; dan geldt de zaterdag ervoor (eigen regel).
  if (gnl) voegToe(googleItems('nl', gnl, { gecontroleerd: datumVan('google-nl'), tot: `${totJaar}-12-31` })
    .filter((i) => !(i.titel === 'Koningsdag' && weekdag(i.wanneer.datum) === 0)), 'google-nl');

  const school = lees(join(bron, 'schoolvakanties.json'));
  if (school) voegToe(schoolvakantieItems(JSON.parse(school), datumVan('schoolvakanties')), 'schoolvakanties');

  const ver = lees(join(bron, 'verenigingen.json'));
  if (ver) {
    // werkgebied: locaties van de verenigingen en de middelpunten van de departementen (beide optioneel)
    let locaties = null; let centra = null;
    try { const t = lees(join(bron, 'ver-locaties.json')); if (t) locaties = JSON.parse(t); } catch { waarschuwingen.push('ver-locaties.json is niet te lezen, verenigingen krijgen geen werkgebied'); }
    try { const t = lees(join(root, 'data', 'dep-centra.json')); if (t) centra = JSON.parse(t).centra ?? null; } catch { waarschuwingen.push('dep-centra.json is niet te lezen, verenigingen krijgen geen werkgebied'); }
    voegToe(verenigingItems(JSON.parse(ver), datumVan('verenigingen'), { locaties, centra }), 'verenigingen');
  }

  const bannerTekst = lees(join(bron, 'cafe-jeudi.json'));
  let banner = STANDAARD_BANNER;
  if (bannerTekst) { try { banner = JSON.parse(bannerTekst); } catch { waarschuwingen.push('cafe-jeudi.json is niet te lezen, de vaste regel (elke donderdag) geldt'); } }
  else waarschuwingen.push('cafe-jeudi.json ontbreekt in data/bron, de vaste regel (elke donderdag 18.00 tot 19.30) geldt');
  voegToe([cafeJeudiItem(banner, datumVan('cafe-jeudi')), cafeJeudiBijzonder(banner, datumVan('cafe-jeudi'))].filter(Boolean), 'cafe-jeudi');

  // 3. rubrieken moeten kloppen
  for (const it of items) if (!RUBRIEK_IDS.includes(it.rubriek)) fouten.push(`item ${it.id}: onbekende rubriek ${it.rubriek}`);

  // 4. dezelfde dag met dezelfde of gelijkwaardige titel uit verschillende bronnen wordt één item
  naamVerenigingBijGelijkeTitel(items);
  const ontdubbeld = ontdubbel(items);
  tellingen.ontdubbeld = ontdubbeld.ontdubbeld;

  return { items: ontdubbeld.items, banner, status, fouten, waarschuwingen, tellingen, verrijking, naamdagen: laadNaamdagen(root), feestdatums };
}
