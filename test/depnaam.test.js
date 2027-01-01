import test from 'node:test';
import assert from 'node:assert/strict';
import { depNaam, gebiedWeergave } from '../public/kalender/kalender-weergave.js';
import { DEPARTEMENTEN } from '../public/kalender/departementen.js';

test('departementsnummer wordt naam met nummer', () => {
  assert.equal(depNaam('21'), "Côte-d'Or (21)");
  assert.equal(depNaam(21), "Côte-d'Or (21)");
  assert.equal(depNaam('2A'), 'Corse-du-Sud (2A)');
  assert.equal(depNaam('2B'), 'Haute-Corse (2B)');
  assert.equal(depNaam('976'), 'Mayotte (976)');
});

test('onbekend nummer of tekst blijft zoals het is', () => {
  assert.equal(depNaam('20'), '20');
  assert.equal(depNaam('99'), '99');
  assert.equal(depNaam('Bretagne'), 'Bretagne');
  assert.equal(depNaam('toString'), 'toString');
});

test('gebied in de metaregel', () => {
  assert.equal(gebiedWeergave(['21']), "Côte-d'Or (21)");
  assert.equal(gebiedWeergave(['24', '47']), 'Dordogne (24), Lot-et-Garonne (47)');
  assert.equal(gebiedWeergave('zone A'), 'zone A');
  assert.equal(gebiedWeergave([]), 'heel Frankrijk');
  assert.equal(gebiedWeergave(null), 'heel Frankrijk');
});

test('lijst heeft precies 101 departementen zonder lange streep', () => {
  const sleutels = Object.keys(DEPARTEMENTEN);
  assert.equal(sleutels.length, 101);
  for (let i = 1; i <= 95; i++) if (i !== 20) assert.ok(DEPARTEMENTEN[String(i).padStart(2, '0')], `ontbreekt ${i}`);
  for (const k of ['2A', '2B', '971', '972', '973', '974', '976']) assert.ok(DEPARTEMENTEN[k], `ontbreekt ${k}`);
  for (const v of Object.values(DEPARTEMENTEN)) assert.ok(!/[\u2013\u2014]/.test(v));
});
