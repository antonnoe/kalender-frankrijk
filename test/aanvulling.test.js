// Aanvulling: een eigen item dat een ontbrekende datum uit een externe feed opvangt (AOW 2027).
// Het mag nooit dubbel naast de feed staan en wijkt voor de feed zodra die de datum weer levert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ontdubbel } from '../lib/ontdubbel.js';
import { voorkomens } from '../lib/model.js';

const feed = (datum, titel = 'AOW wordt uitbetaald') => ({
  id: `fc-ned-${datum}-aow`, titel, rubriek: 'uitkeringen', doelgroepen: ['gepensioneerde'], soort: 'datum',
  wanneer: { type: 'datum', datum }, gebied: 'Nederland', herkomst: 'fiscaal-nederland',
});
const aanv = (datum) => ({
  id: `aow-${datum.slice(0, 7)}`, titel: 'AOW wordt uitbetaald', rubriek: 'uitkeringen', doelgroepen: ['gepensioneerde'], soort: 'datum',
  wanneer: { type: 'datum', datum }, gebied: 'Nederland', herkomst: 'eigen', aanvulling: true,
});
const DATA = ['2027-01-21', '2027-02-23', '2027-03-23'];
const zichtbaar = (items) => items.flatMap((i) => voorkomens(i.wanneer, '2027-01-01', '2027-12-31').map((o) => `${o.start}|${i.id}`)).sort();

test('feed mist alles: de aanvullingen blijven staan, een per datum', () => {
  const { items } = ontdubbel(DATA.map(aanv));
  assert.equal(zichtbaar(items).length, 3);
});

test('feed levert een deel: per datum precies een item, de feed wint waar hij er is', () => {
  const { items } = ontdubbel([feed('2027-01-21'), ...DATA.map(aanv)]);
  const z = zichtbaar(items);
  assert.equal(z.length, 3);
  assert.ok(z.includes('2027-01-21|fc-ned-2027-01-21-aow'));
  assert.ok(!z.some((x) => x.startsWith('2027-01-21|aow-')));
});

test('feed weer volledig: alle aanvullingen verdwijnen, de identiteit van de feed blijft', () => {
  const { items } = ontdubbel([...DATA.map((d) => feed(d)), ...DATA.map(aanv)]);
  const z = zichtbaar(items);
  assert.deepEqual(z, DATA.map((d) => `${d}|fc-ned-${d}-aow`));
});

test('dubbel met een andere schrijfwijze van de titel telt als hetzelfde', () => {
  const { items } = ontdubbel([feed('2027-02-23', 'AOW wordt uitbetaald.'), aanv('2027-02-23')]);
  assert.equal(zichtbaar(items).length, 1);
});

test('feed op een andere dag dan de aanvulling: beide blijven (de jaarcontrole meldt dit als conflict)', () => {
  const { items } = ontdubbel([feed('2027-03-24'), aanv('2027-03-23')]);
  assert.equal(zichtbaar(items).length, 2);
});
