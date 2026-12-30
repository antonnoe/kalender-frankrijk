import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { feestdagenVanJaar, vulFeestdagenAan, soldes, feteDesMeres, JAREN_VOORUIT } from '../lib/berekend.js';
import { laadAlles, ROOT } from '../lib/laden.js';
import { itemsInBereik } from '../lib/engine.js';

const VAST_BRON = join(import.meta.dirname, 'fixtures', 'echt', 'bron'); // vaste kopie, nooit de dagelijkse data/bron
const laad = (vandaag = '2026-12-30') => laadAlles(ROOT, { bron: VAST_BRON, vandaag });

test('de berekende feestdagen zijn precies die van calendrier.api.gouv.fr, voor elk jaar dat de bron heeft', () => {
  const bron = JSON.parse(readFileSync(join(VAST_BRON, 'feestdagen.json'), 'utf8'));
  for (const g of Object.keys(bron)) for (const [j, l] of Object.entries(bron[g])) assert.deepEqual(Object.keys(feestdagenVanJaar(Number(j), g)).sort(), Object.keys(l).sort(), `${g} ${j}`);
  for (const [d, n] of Object.entries(feestdagenVanJaar(2027, 'alsace-moselle'))) assert.equal(bron['alsace-moselle'][2027][d], n);
});
test('een jaar uit de bron gaat voor, een ontbrekend jaar wordt berekend', () => {
  const r = vulFeestdagenAan({ metropole: { 2027: { '2027-01-01': 'x' } } }, 2027, 2028);
  assert.deepEqual(r.metropole[2027], { '2027-01-01': 'x' });
  assert.equal(r.metropole[2028]['2028-12-25'], 'Jour de Noël');
});
test('soldes: de vaste regel voor 2024, 2026 en 2027 (een eenmalige verlenging per arrêté is handwerk)', () => {
  assert.equal(soldes(2024, 'hiver').van, '2024-01-10');
  assert.equal(soldes(2024, 'ete').van, '2024-06-26');
  assert.equal(soldes(2026, 'hiver').van, '2026-01-07');
  assert.deepEqual(soldes(2026, 'ete'), { van: '2026-06-24', tot: '2026-07-21' });
  assert.deepEqual(soldes(2027, 'hiver'), { van: '2027-01-06', tot: '2027-02-02' });
  assert.deepEqual(soldes(2027, 'ete'), { van: '2027-06-23', tot: '2027-07-20' });
});
test('fête des mères: laatste zondag van mei, tenzij dat Pinksteren is', () => {
  assert.equal(feteDesMeres(2027), '2027-05-30');
  assert.equal(feteDesMeres(2023), '2023-06-04');
});
const titelsOp = (res, datum) => itemsInBereik(res.items, datum, datum).filter((i) => i.rubriek !== 'verenigingen').map((i) => i.titel);
const VAST = [['01-01', /^Nieuwjaarsdag/], ['02-14', /^Valentijnsdag/], ['04-01', /Poisson/], ['05-04', /Dodenherdenking/], ['07-14', /14 juillet/], ['10-31', /^Halloween/],
  ['11-11', /Wapenstilstand/], ['12-24', /^Kerstavond/], ['12-25', /kerstdag/i], ['12-26', /^Tweede kerstdag in Nederland/], ['12-31', /^Oudejaarsavond/]];
const EEN_PER_JAAR = [/^Soldes d'hiver/, /^Soldes d'été/, /Beaujolais/, /Mardi gras/, /Koningsdag$/, /Prinsjesdag/, /Fête de la musique/, /^Vaderdag/, /grands-mères/,
  /^Moederdag/, /Fête des mères|Mother's Day/, /^Eerste paasdag/i, /^Eerste pinksterdag/i];

function controleerJaar(res, j) {
  const l = itemsInBereik(res.items, `${j}-01-01`, `${j}-12-31`);
  for (const [d, re] of VAST) assert.equal(titelsOp(res, `${j}-${d}`).filter((t) => re.test(t)).length, 1, `${j}-${d}: ${titelsOp(res, `${j}-${d}`)}`);
  for (const re of EEN_PER_JAAR) assert.equal(l.filter((i) => re.test(i.titel)).flatMap((i) => i.voorkomens).length, 1, `${j} ${re}`);
}

test('de kalender houdt nooit op: elk van de komende tien jaren heeft de vaste dagen, precies één keer', () => {
  const res = laad();
  for (let j = 2027; j <= 2026 + JAREN_VOORUIT; j++) controleerJaar(res, j);
});

test('Koningsdag op zaterdag als 27 april een zondag is', () => {
  const l = itemsInBereik(laad().items, '2031-04-25', '2031-04-28').filter((i) => /^Koningsdag/.test(i.titel));
  assert.deepEqual(l.flatMap((i) => i.voorkomens.map((v) => v.van)), ['2031-04-26']);
});

test('na de jaarwisseling blijft ook het lopende jaar compleet', () => {
  for (const nu of [2027, 2028, 2031, 2040]) {
    const res = laad(`${nu}-03-01`);
    for (const j of [Math.max(2027, nu), nu + JAREN_VOORUIT]) controleerJaar(res, j);
  }
});

test('Driekoningen staat elk jaar op 6 januari, precies een keer', async () => {
  const { laadAlles, ROOT } = await import('../lib/laden.js');
  const { itemsInBereik } = await import('../lib/engine.js');
  const { items } = laadAlles(ROOT, { bron: `${ROOT}/test/fixtures/echt/bron`, vandaag: '2026-12-30' });
  for (const jaar of [2027, 2028, 2036]) {
    const dag = itemsInBereik(items, `${jaar}-01-06`, `${jaar}-01-06`, {}, '').filter((i) => /driekoningen/i.test(i.titel));
    assert.deepEqual(dag.map((i) => i.id), ['driekoningen'], String(jaar));
  }
});
