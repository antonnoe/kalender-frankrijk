// Dagverhalen: technische controle, voorrang en wat bezoekers zien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { valideerVerhaal, laadVerhalen, verhalenVoorDag, publiekVerhaal } from '../lib/verhalen.js';

const TEKST = 'Dit is een testtekst van ruim veertig woorden zodat de controle op lengte geen waarschuwing geeft. '.repeat(3);
const goed = (extra = {}) => ({
  id: 'verhaal-2027-07-14-bastille', datum: '2027-07-14', categorie: 'revolutie', kop: 'Kop', opening: 'Opening.', tekst: TEKST,
  bronnen: [{ houder: 'BnF', url: 'https://www.bnf.fr/', geraadpleegd: '2026-12-31' }], status: 'concept', ...extra,
});
const ctx = (extra = {}) => ({ bestand: '2027-07.yaml', maand: '2027-07', beelden: new Set(['quatorze-juillet']), itemIds: new Set(['iets']), ...extra });
const fouten = (raw, c = ctx()) => valideerVerhaal(raw, c).fouten.join('\n');

test('een goed verhaal is geldig', () => { assert.equal(fouten(goed()), ''); });
test('ongeldige datum', () => { assert.match(fouten(goed({ datum: '2027-02-30', id: 'verhaal-2027-02-30-x' }), ctx({ maand: '2027-02' })), /bestaat niet/); });
test('dubbel id', () => { assert.match(fouten(goed(), ctx({ bekendeIds: new Set(['verhaal-2027-07-14-bastille']) })), /komt al eerder voor/); });
test('id past niet bij datum', () => { assert.match(fouten(goed({ id: 'verhaal-2027-07-15-bastille' })), /moet beginnen met verhaal-2027-07-14-/); });
test('verplicht veld ontbreekt', () => { const r = goed(); delete r.kop; assert.match(fouten(r), /verplicht veld "kop"/); });
test('onbekende categorie', () => { assert.match(fouten(goed({ categorie: 'sport' })), /categorie "sport" kan niet/); });
test('geen bron of geen https', () => {
  assert.match(fouten(goed({ bronnen: [] })), /minstens één bron/);
  assert.match(fouten(goed({ bronnen: [{ houder: 'x', url: 'http://x.fr', geraadpleegd: '2026-12-31' }] })), /https-adres/);
  assert.match(fouten(goed({ bronnen: [{ houder: 'x', url: 'https://x.fr' }] })), /geraadpleegd/);
});
test('ongeldig gebied of INSEE-code', () => {
  assert.match(fouten(goed({ gebied: 'Gelderland' })), /gebied/);
  assert.match(fouten(goed({ plaats: { naam: 'Lyon', insee: '123' } })), /INSEE/);
  assert.equal(fouten(goed({ plaats: { naam: 'Ajaccio', insee: '2A004', lat: 41.92, lon: 8.74 } })), '');
});
test('illustratie die niet bestaat', () => { assert.match(fouten(goed({ banner: 'bestaat-niet' })), /bestaat niet in de dagbanners/); });
test('kalenderitem dat niet bestaat', () => { assert.match(fouten(goed({ items: ['weg'] })), /kalenderitem "weg" bestaat niet/); });
test('tegenstrijdige status', () => {
  assert.match(fouten(goed({ status: 'gecontroleerd' })), /vraagt gecontroleerd_op/);
  assert.match(fouten(goed({ gecontroleerd_op: '2026-12-31' })), /spreekt elkaar tegen/);
  assert.equal(fouten(goed({ status: 'gecontroleerd', gecontroleerd_op: '2026-12-31', gecontroleerd_door: 'eindredactie' })), '');
});
test('een historisch feit dat als afspraak klinkt geeft een waarschuwing', () => {
  const r = valideerVerhaal(goed({ tekst: TEKST + ' Aanvang om 20.00 uur, reserveer nu.' }), ctx());
  assert.match(r.waarschuwingen.join('\n'), /klinkt als een afspraak/);
});
test('lang streepje, HTML en datum in het verkeerde maandbestand', () => {
  assert.match(fouten(goed({ kop: 'Kop — streep' })), /lang streepje/);
  assert.match(fouten(goed({ tekst: TEKST + '<b>x</b>' })), /HTML/);
  assert.match(fouten(goed(), ctx({ maand: '2027-08' })), /hoort niet in bestand 2027-08/);
});
test('jaartal na de datum kan niet', () => { assert.match(fouten(goed({ jaartal: 2030 })), /ligt na de datum/); });

function map(bestanden) {
  const root = mkdtempSync(join(tmpdir(), 'verhalen-'));
  mkdirSync(join(root, 'data', 'verhalen'), { recursive: true });
  for (const [naam, tekst] of Object.entries(bestanden)) writeFileSync(join(root, 'data', 'verhalen', naam), tekst);
  return root;
}
const yaml = (v) => `- id: ${v.id}\n${v.datum ? `  datum: ${v.datum}\n` : `  jaarlijks: "${v.jaarlijks}"\n`}  categorie: geschiedenis\n  kop: "${v.kop ?? 'Kop'}"\n  opening: "Opening."\n  tekst: "${TEKST}"\n  primair: ${v.primair ?? 'ja'}\n  bronnen:\n    - {houder: BnF, url: "https://www.bnf.fr/", geraadpleegd: 2026-12-31}\n  status: ${v.status ?? 'gecontroleerd'}\n${(v.status ?? 'gecontroleerd') === 'gecontroleerd' ? '  gecontroleerd_op: 2026-12-31\n  gecontroleerd_door: eindredactie\n' : ''}${v.vervangt ? `  vervangt: ${v.vervangt}\n` : ''}`;

test('twee primaire verhalen op één dag is een fout', () => {
  const root = map({ '2027-03.yaml': yaml({ id: 'verhaal-2027-03-18-a', datum: '2027-03-18' }) + yaml({ id: 'verhaal-2027-03-18-b', datum: '2027-03-18' }) });
  assert.match(laadVerhalen(root).fouten.join('\n'), /twee primaire verhalen/);
});
test('een vaste datum gaat voor een jaarlijks verhaal; een concept is nooit openbaar', () => {
  const root = map({
    'jaarlijks-03.yaml': yaml({ id: 'verhaal-jaarlijks-03-18-commune', jaarlijks: '03-18', kop: 'Jaarlijks' }),
    '2027-03.yaml': yaml({ id: 'verhaal-2027-03-18-jubileum', datum: '2027-03-18', kop: 'Jubileum' }) + yaml({ id: 'verhaal-2027-03-19-concept', datum: '2027-03-19', status: 'concept' }),
  });
  const { verhalen, fouten: f } = laadVerhalen(root);
  assert.deepEqual(f, []);
  const dag = verhalenVoorDag(verhalen, '2027-03-18');
  assert.equal(dag.primair.kop, 'Jubileum');
  assert.equal(verhalenVoorDag(verhalen, '2027-03-19').primair, null);
  assert.equal(verhalenVoorDag(verhalen, '2028-03-18').primair.kop, 'Jaarlijks'); // hergebruik in een volgend jaar
  assert.equal(publiekVerhaal(dag.primair, '2027-03-18').gecontroleerd_door, undefined); // geen interne velden
});
test('een correctie met vervangt laat het oude verhaal verdwijnen, zonder het te wissen', () => {
  const root = map({ '2027-03.yaml': yaml({ id: 'verhaal-2027-03-18-oud', datum: '2027-03-18', kop: 'Oud' }) + yaml({ id: 'verhaal-2027-03-18-nieuw', datum: '2027-03-18', kop: 'Nieuw', vervangt: 'verhaal-2027-03-18-oud' }) });
  const { verhalen, fouten: f } = laadVerhalen(root);
  assert.deepEqual(f, []);
  assert.equal(verhalenVoorDag(verhalen, '2027-03-18').primair.kop, 'Nieuw');
});
test('de vijf voorbeeldverhalen in docs/voorbeelden zijn technisch geldig en staan op concept', () => {
  const root = mkdtempSync(join(tmpdir(), 'vb-'));
  cpSync('docs/voorbeelden', join(root, 'data', 'verhalen'), { recursive: true, filter: (p) => !p.includes('rubriek') });
  const { verhalen, fouten: f } = laadVerhalen(root, { beelden: new Set(['quatorze-juillet', 'wapenstilstand']) });
  assert.deepEqual(f, []);
  assert.equal(verhalen.length, 5);
  assert.ok(verhalen.every((v) => v.status === 'concept' && v.kop.startsWith('TEST')));
});
