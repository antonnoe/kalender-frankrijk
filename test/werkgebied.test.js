import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afstandKm, werkgebied, WERKGEBIED_MAX } from '../lib/gebied.js';
import { verenigingItems } from '../lib/bronnen.js';
import { vandaagInHetKort, itemsInBereik } from '../lib/engine.js';
import { leesDep } from '../lib/gebied.js';
import { laadAlles } from '../lib/laden.js';

const DATA = join(import.meta.dirname, '..', 'data');
const lees = (p) => JSON.parse(readFileSync(join(DATA, p), 'utf8'));
// Vaste kopie van 11-12-2026. Nooit de dagelijkse kopie in data/bron: die verandert, en dan hield een verdwenen activiteit de hele
// dagelijkse bijwerking tegen (gebeurd van 12 tot en met 30 december 2026).
const VAST = join(import.meta.dirname, 'fixtures', 'werkgebied');
const bron = JSON.parse(readFileSync(join(VAST, 'verenigingen.json'), 'utf8'));
const locaties = JSON.parse(readFileSync(join(VAST, 'ver-locaties.json'), 'utf8'));
const centra = lees('dep-centra.json').centra;
const items = verenigingItems(bron, '2026-12-02', { locaties, centra });
const zonder = verenigingItems(bron, '2026-12-02');
const van = (vid) => items.filter((i) => i.id.startsWith(`vereniging-${vid}-`));

test('afstand: Narbonne naar Pau is ruim 300 km, hetzelfde punt is 0', () => {
  assert.equal(afstandKm(43, 1, 43, 1), 0);
  assert.ok(Math.abs(afstandKm(43.18, 3.0, 43.3, -0.37) - 275) < 15);
});

test('werkgebied: gesorteerd op afstand, hooguit 12, onbruikbare invoer geeft null', () => {
  const w = werkgebied({ lat: 43.24, lon: 1.31, radius_km: 140 }, centra);
  assert.ok(w.length <= WERKGEBIED_MAX);
  assert.equal(w.length, new Set(w).size);
  assert.equal(werkgebied({ lat: 43.24, lon: 1.31, radius_km: 5000 }, centra).length, WERKGEBIED_MAX);
  assert.equal(werkgebied(undefined, centra), null);
  assert.equal(werkgebied({ lat: 'x', lon: 1, radius_km: 10 }, centra), null);
  assert.equal(werkgebied({ lat: 43, lon: 1, radius_km: 10 }, null), null);
});

test('NVLR heeft 11, 31 en 34 (34 via een eigen event met postcode), niet 59', () => {
  const metWerkgebied = van('nvlr').filter((i) => i.werkgebied);
  assert.ok(metWerkgebied.length > 0);
  for (const i of metWerkgebied) {
    assert.ok(i.werkgebied.includes('11'), i.id);
    assert.ok(i.werkgebied.includes('34'), i.id);
    assert.ok(i.werkgebied.includes('31'), i.id);
    assert.ok(!i.werkgebied.includes('59'), i.id);
    assert.equal(i.gebied, 'heel Frankrijk', 'gebied blijft ongewijzigd');
  }
});

test('Cercle Néerlandais Lille heeft 59 en niet 11', () => {
  const lille = van('cercle-neerlandais-lille');
  assert.ok(lille.length > 0);
  for (const i of lille) { assert.ok(i.werkgebied.includes('59'), i.id); assert.ok(!i.werkgebied.includes('11'), i.id); }
});

test('een item met postcode houdt alleen gebied, geen werkgebied', () => {
  const m = items.find((i) => i.id.startsWith('vereniging-nvlr-') && /Roujan/.test(i.tekst));
  const metPostcode = items.filter((i) => Array.isArray(i.gebied));
  assert.ok(metPostcode.length > 0);
  assert.ok(metPostcode.every((i) => i.werkgebied === undefined));
  assert.ok(m);
});

test('nationale vereniging krijgt nooit een werkgebied; zonder locaties verandert er niets', () => {
  assert.ok(van('nederlanders-fr').every((i) => i.werkgebied === undefined));
  const nat = { verenigingen: [{ id: 'nederlanders-fr', afkorting: 'NLFR', naam: 'NLFR', regio: 'Nationaal (heel Frankrijk)', events: [{ datum: '2026-12-16', titel: 'Online praatje', plaats: 'online' }] }] };
  const l = { 'nederlanders-fr': { lat: 46, lon: 2, radius_km: 600 } };
  assert.equal(verenigingItems(nat, '2026-12-02', { locaties: l, centra })[0].werkgebied, undefined);
  assert.deepEqual(zonder.map((i) => i.id), items.map((i) => i.id));
  assert.ok(zonder.every((i) => i.werkgebied === undefined));
  assert.deepEqual(zonder.map((i) => i.gebied), items.map((i) => i.gebied));
});

const alles = laadAlles(undefined, { bron: join(import.meta.dirname, 'fixtures', 'echt', 'bron'), vandaag: '2026-12-02' });
const res = { ...alles, items: [...alles.items.filter((i) => i.herkomst !== 'verenigingen'), ...items] };
const titels = (v) => v.regels.map((r) => r.tekst).join(' | ');

test('dep=59 toont de Lille-borrel en niet de Bijpraatlunch Capendu; dep=11 andersom', () => {
  const lille = vandaagInHetKort(res.items, res.banner, '2026-12-17', { dep: leesDep('59') });
  assert.match(titels(lille), /Sinterkerstborrel/);
  const capenduNiet = vandaagInHetKort(res.items, res.banner, '2026-12-16', { dep: leesDep('59') });
  assert.doesNotMatch(titels(capenduNiet), /Capendu/);
  const capendu = vandaagInHetKort(res.items, res.banner, '2026-12-16', { dep: leesDep('11') });
  assert.match(titels(capendu), /Capendu/);
  const lilleIn11 = vandaagInHetKort(res.items, res.banner, '2026-12-17', { dep: leesDep('11') });
  assert.doesNotMatch(titels(lilleIn11), /Sinterkerstborrel/);
});

test('zonder dep is het antwoord ongewijzigd, met en zonder werkgebied', () => {
  const zonderWg = res.items.map((i) => { const { werkgebied: _w, ...rest } = i; return rest; });
  for (const d of ['2026-12-16', '2026-12-17', '2026-12-02']) {
    assert.deepEqual(vandaagInHetKort(res.items, res.banner, d), vandaagInHetKort(zonderWg, res.banner, d), d);
  }
  assert.match(titels(vandaagInHetKort(res.items, res.banner, '2026-12-16')), /Capendu/);
});

test('dep=geen laat nog steeds geen verenigingen toe; /api/items stuurt werkgebied mee', () => {
  const v = vandaagInHetKort(res.items, res.banner, '2026-12-16', { dep: leesDep('geen') });
  assert.doesNotMatch(titels(v), /Capendu/);
  const lijst = itemsInBereik(res.items, '2026-12-16', '2026-12-16');
  const c = lijst.find((i) => /Capendu/.test(i.titel));
  assert.ok(c.werkgebied.includes('11'));
  assert.equal(c.gebied, 'heel Frankrijk');
});
