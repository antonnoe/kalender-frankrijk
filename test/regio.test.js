// Mijn omgeving: regels voor wat de afstandskeuze wel en niet verbergt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { regioOordeel, gemeenteKeuze, omgevingVraag, afstandKm, itemDepartementen, isOnline } from '../public/kalender/kalender-weergave.js';
import { readFileSync } from 'node:fs';

const centra = JSON.parse(readFileSync('data/dep-centra.json', 'utf8')).centra;
const bergerac = { dep: '24', centrum: [44.853, 0.483], straal: 50 };
const item = (x) => ({ titel: 'X', tekst: '', rubriek: 'verenigingen', gebied: 'heel Frankrijk', ...x });

test('zonder keuze (Heel Frankrijk) blijft alles staan', () => {
  assert.deepEqual(regioOordeel(item({ gebied: ['13'] }), null, centra), { toon: true, label: null });
});
test('landelijke verplichtingen blijven altijd staan, ook ver weg', () => {
  for (const r of ['fiscaal', 'uitkeringen', 'school', 'feestdagen', 'stemmen']) {
    assert.equal(regioOordeel(item({ rubriek: r, herkomst: 'eigen' }), bergerac, centra).toon, true, r);
    assert.equal(regioOordeel(item({ rubriek: r, gebied: ['67'] }), bergerac, centra).toon, true, r + ' met eigen gebied');
  }
  assert.equal(regioOordeel(item({ rubriek: 'fiscaal', gebied: 'Nederland' }), bergerac, centra).toon, true);
});
test('uitje in je eigen departement: zonder kilometers, met label', () => {
  assert.deepEqual(regioOordeel(item({ gebied: ['24'] }), bergerac, centra), { toon: true, label: 'In jouw departement' });
  assert.deepEqual(regioOordeel(item({ werkgebied: ['24', '16'] }), bergerac, centra), { toon: true, label: 'In jouw departement' });
});
test('uitje net over de departementsgrens telt mee als het buurdepartement binnen de straal ligt', () => {
  // Lot-et-Garonne begint vlak onder Bergerac; zijn middelpunt ligt 54 km weg (straal + marge van 45 km)
  const lotEtGaronne = item({ gebied: ['47'] });
  assert.deepEqual(regioOordeel(lotEtGaronne, { ...bergerac, straal: 25 }, centra), { toon: true, label: 'In een buurdepartement' });
  assert.equal(regioOordeel(item({ gebied: ['19'] }), { ...bergerac, straal: 50 }, centra).toon, false); // Corrèze, 123 km
  assert.equal(regioOordeel(item({ gebied: ['19'] }), { ...bergerac, straal: 100 }, centra).toon, true);
  assert.equal(regioOordeel(item({ gebied: ['13'] }), { ...bergerac, straal: 100 }, centra).toon, false); // Bouches-du-Rhône
});
test('online bijeenkomst staat los van afstand', () => {
  const meet = item({ titel: 'Café Jeudi', link: 'https://meet.google.com/abc', gebied: ['67'] });
  assert.ok(isOnline(meet));
  assert.deepEqual(regioOordeel(meet, bergerac, centra), { toon: true, label: 'Online' });
});
test('vereniging zonder bekende plek: alleen onder Heel Frankrijk', () => {
  assert.equal(regioOordeel(item({ herkomst: 'verenigingen' }), bergerac, centra).toon, false);
  assert.deepEqual(itemDepartementen(item({})), []);
});
test('gemeente: departement uit de officiële gegevens, Corsica en voorloopnul', () => {
  const ajaccio = gemeenteKeuze({ nom: 'Ajaccio', code: '2A004', codeDepartement: '2A', departement: { nom: 'Corse-du-Sud' }, region: { nom: 'Corse' }, centre: { type: 'Point', coordinates: [8.7386, 41.9267] } }, '20000');
  assert.equal(ajaccio.dep, '2A'); // niet "20" uit de postcode
  assert.deepEqual(ajaccio.centrum, [41.9267, 8.7386]);
  assert.equal(omgevingVraag('01000').waarde, '01000'); // voorloopnul blijft
  assert.equal(gemeenteKeuze({ nom: 'Bourg-en-Bresse', code: '01053', codeDepartement: '01' }, '01000').postcode, '01000');
  assert.equal(gemeenteKeuze({ nom: 'x' }), null);
  assert.equal(omgevingVraag('123'), null);
});
test('afstand hemelsbreed: Parijs tot Lyon circa 392 km', () => {
  assert.ok(Math.abs(afstandKm([48.8566, 2.3522], [45.764, 4.8357]) - 392) < 5);
});
