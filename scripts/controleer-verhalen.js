// Technische controle van dagverhalen, vóór ze in data/verhalen komen.
//   node scripts/controleer-verhalen.js                      alle bestanden in data/verhalen
//   node scripts/controleer-verhalen.js pad/2027-03.yaml     losse bestanden (bijvoorbeeld een aanlevering)
//   --items pad.yaml   extra kalenderitems die de verhalen mogen noemen (alleen voor voorbeelden)
//   --banners pad.json dagbanner-dagen.json uit nlfr-v2, om te zien of beeld en dagbanner bij elkaar passen
// Exitcode 1 bij een technische fout. Inhoudelijke juistheid kan dit script NIET beoordelen: het telt alleen hoeveel
// verhalen een mens als gecontroleerd heeft gemarkeerd.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { laadAlles, ROOT } from '../lib/laden.js';
import { laadRubriekBestand, leesBlokken } from '../lib/yamlladen.js';
import { valideerVerhaal } from '../lib/verhalen.js';

const args = process.argv.slice(2);
const opt = (naam) => { const i = args.indexOf(naam); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const extraItems = opt('--items');
const bannerPad = opt('--banners');
const bestanden = args.length ? args : (existsSync(join(ROOT, 'data', 'verhalen')) ? readdirSync(join(ROOT, 'data', 'verhalen')).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(ROOT, 'data', 'verhalen', f)) : []);

const res = laadAlles(ROOT);
const itemIds = new Set(res.items.map((i) => i.id));
if (extraItems) for (const i of laadRubriekBestand(extraItems, { bekendeIds: new Set() }).items) itemIds.add(i.id);
const beelden = new Set(JSON.parse(readFileSync(join(ROOT, 'data', 'dagbanner-beelden.json'), 'utf8')).beelden);
const banners = bannerPad ? JSON.parse(readFileSync(bannerPad, 'utf8')) : null;

const fouten = []; const waarschuwingen = []; const ok = [];
const bekendeIds = new Set();
for (const pad of bestanden) {
  const b = basename(pad);
  const maand = /^(\d{4}-\d{2})\.ya?ml$/.exec(b)?.[1] ?? (/^jaarlijks-(\d{2})\.ya?ml$/.exec(b) ? `0000-${b.slice(10, 12)}` : null);
  if (!maand) fouten.push(`${b}: bestandsnaam moet JJJJ-MM.yaml of jaarlijks-MM.yaml zijn`);
  const { blokken, fouten: syntax } = leesBlokken(readFileSync(pad, 'utf8'), b);
  fouten.push(...syntax);
  for (const { ruw, lijn } of blokken) {
    const r = valideerVerhaal(ruw, { bestand: b, lijn, bekendeIds, itemIds, beelden, banners, maand });
    fouten.push(...r.fouten); waarschuwingen.push(...r.waarschuwingen);
    if (r.verhaal) { bekendeIds.add(r.verhaal.id); ok.push(r.verhaal); }
  }
}
// één primair verhaal per dag
const perDag = new Map();
for (const v of ok) {
  if (!v.primair || v.status === 'afgekeurd') continue;
  const k = v.datum ?? `jaarlijks-${v.jaarlijks}`;
  if (perDag.has(k)) fouten.push(`twee primaire verhalen op ${k}: ${perDag.get(k)} en ${v.id}`);
  else perDag.set(k, v.id);
}
// dezelfde tekst twee keer
const teksten = new Map();
for (const v of ok) { const t = v.tekst.replace(/\s+/g, ' ').toLowerCase(); if (teksten.has(t)) fouten.push(`zelfde tekst in ${teksten.get(t)} en ${v.id}`); else teksten.set(t, v.id); }

const tel = (s) => ok.filter((v) => v.status === s).length;
console.log(`Technische controle: ${bestanden.length} bestand(en), ${ok.length} geldige verhalen, ${fouten.length} fout(en), ${waarschuwingen.length} waarschuwing(en).`);
console.log(`Inhoudelijke status (door een mens gezet, niet door dit script beoordeeld): gecontroleerd ${tel('gecontroleerd')}, concept ${tel('concept')}, afgekeurd ${tel('afgekeurd')}.`);
for (const f of fouten) console.log(`FOUT  ${f}`);
for (const w of waarschuwingen) console.log(`let op ${w}`);
process.exitCode = fouten.length ? 1 : 0;
