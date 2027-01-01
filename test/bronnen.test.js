import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leesIcs, ontstreep, fiscaleItems, feestdagItems, googleItems, schoolvakantieItems, verenigingItems, cafeJeudiVandaag, cafeJeudiItem, cafeJeudiBijzonder, decodeer } from '../lib/bronnen.js';
import { laadVerrijking } from '../lib/verrijking.js';
import { laadAlles, ROOT } from '../lib/laden.js';

const VAST_BRON = join(import.meta.dirname, 'fixtures', 'echt', 'bron'); // vaste kopie, nooit de dagelijkse data/bron
const FIX = join(import.meta.dirname, 'fixtures', 'root', 'data');
const lees = (n) => readFileSync(join(FIX, 'bron', n), 'utf8');
const verrijking = laadVerrijking(join(ROOT, 'data', 'verrijking-fiscaal.yaml'));

test('de verrijkingsregels zijn zelf geldig', () => {
  assert.deepEqual(verrijking.fouten, []);
  assert.ok(verrijking.regels.length >= 20);
});

test('lange streepjes in titels worden komma\'s', () => {
  assert.equal(ontstreep('Taxe foncière — uiterste betaaldatum'), 'Taxe foncière, uiterste betaaldatum');
  assert.equal(ontstreep('A – B — C'), 'A, B, C');
});

test('iCal: ontvouwen, ontsnappen en hele dagen', () => {
  const ev = leesIcs('BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261116\r\nDTEND;VALUE=DATE:20261117\r\nSUMMARY:Een\\, twee\r\n  en drie\r\nEND:VEVENT\r\n');
  assert.equal(ev[0].titel, 'Een, twee en drie');
  assert.equal(ev[0].start, '2026-11-16');
  assert.equal(ev[0].einde, '2026-11-16');
});

test('fiscale feed: verrijking, groep, streepjes en samenvoegen van dubbelen', () => {
  const r = fiscaleItems('particulier', lees('fiscaal-particulier.ics'), verrijking);
  assert.equal(r.ingelezen, 3);
  const ifi = r.items.find((i) => i.titel.includes('uiterste betaaldatum'));
  assert.equal(ifi.titel, 'Vermogensbelasting vastgoed (IFI), uiterste betaaldatum');
  assert.deepEqual(ifi.doelgroepen, ['huiseigenaar']);
  assert.deepEqual(ifi.aftellen, [14, 7, 1]);
  assert.equal(ifi.groep, 'ifi-2026');
  assert.match(ifi.link, /^https:\/\/infofrankrijk\.com\//);
  const online = r.items.find((i) => i.titel.includes('online'));
  assert.deepEqual(online.aftellen, []);
  assert.equal(online.groep, 'ifi-2026');
  const pas = r.items.find((i) => /maandafschrijving/.test(i.titel));
  assert.deepEqual(pas.aftellen, []);

  const pro = fiscaleItems('professionnel', lees('fiscaal-professionnel.ics'), verrijking);
  assert.equal(pro.ingelezen, 3);
  assert.equal(pro.samengevoegd, 1, 'twee keer "Btw-plichtige ondernemingen" op 13 november worden één item');
  assert.equal(pro.items.length, 2);
  for (const i of pro.items) {
    assert.deepEqual(i.doelgroepen, ['ondernemer']);
    assert.ok(!i.toon_in.includes('nieuwsbrief'), 'ondernemersitems staan standaard niet in de nieuwsbrief');
    assert.equal(i.rubriek, 'fiscaal');
  }
});

test('fiscale feed Nederland: AOW gaat naar rubriek uitkeringen', () => {
  const r = fiscaleItems('nederland', lees('fiscaal-nederland.ics'), verrijking);
  assert.equal(r.items[0].rubriek, 'uitkeringen');
  assert.deepEqual(r.items[0].doelgroepen, ['gepensioneerde']);
  assert.equal(r.items[0].gebied, 'Nederland');
});

test('id\'s van ingelezen items zijn stabiel en uniek', () => {
  const a = fiscaleItems('particulier', lees('fiscaal-particulier.ics'), verrijking).items.map((i) => i.id);
  const b = fiscaleItems('particulier', lees('fiscaal-particulier.ics'), verrijking).items.map((i) => i.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});

test('feestdagen: Elzas-Moezel krijgt zijn eigen gebied, wettelijke dagen heel Frankrijk', () => {
  const items = feestdagItems(JSON.parse(lees('feestdagen.json')), '2026-11-02');
  const per = Object.fromEntries(items.map((i) => [i.wanneer.datum, i]));
  assert.equal(per['2026-11-01'].titel, 'Allerheiligen (Toussaint)');
  assert.equal(per['2026-11-01'].gebied, 'heel Frankrijk');
  assert.equal(per['2026-12-26'].gebied, 'Elzas-Moezel');
  assert.equal(per['2026-12-26'].titel, 'Tweede kerstdag (Saint-Étienne)');
  assert.equal(items.length, 4, 'dezelfde dag in beide gebieden is één item');
});

test('Google: aanvulling, nooit dubbel met een wettelijke feestdag', () => {
  const fr = googleItems('fr', lees('google-fr.ics'), { bekendeFeestdagen: new Set(['2026-11-11']), gecontroleerd: '2026-11-02' });
  assert.deepEqual(fr.map((i) => i.titel), ['Eerste advent']);
  const nl = googleItems('nl', lees('google-nl.ics'), { gecontroleerd: '2026-11-02' });
  assert.equal(nl[0].gebied, 'Nederland');
  assert.ok(!nl[0].toon_in.includes('nieuwsbrief'));
});

test('schoolvakanties: zones met dezelfde data gaan samen', () => {
  const items = schoolvakantieItems(JSON.parse(lees('schoolvakanties.json')), '2026-11-02');
  assert.equal(items.length, 2);
  assert.equal(items[0].titel, 'Herfstvakantie');
  assert.deepEqual(items[0].gebied, ['zone A', 'zone B', 'zone C']);
  // end_date van de bron (2 november) is de dag waarop de lessen weer beginnen: die is geen vakantiedag (audit 31-12-2026)
  assert.deepEqual(items[0].wanneer, { type: 'periode', van: '2026-10-17', tot: '2026-11-01' });
  assert.match(items[0].tekst, /tot en met zondag 1 november; de lessen beginnen weer op maandag 2 november/);
  assert.equal(items[1].titel, 'Voorjaarsvakantie zone C');
});

test('verenigingen: Café Jeudi wordt overgeslagen, de banner is leidend', () => {
  const items = verenigingItems(JSON.parse(lees('verenigingen.json')), '2026-11-02');
  assert.equal(items.length, 1);
  assert.equal(items[0].titel, 'Jeu de boules');
  assert.equal(decodeer('&#34;Côté&#34; &amp; Co'), '"Côté" & Co');
});

test('Café Jeudi alleen op donderdag en alleen als de banner aan staat', () => {
  const aan = JSON.parse(lees('cafe-jeudi.json'));
  assert.ok(cafeJeudiVandaag(aan, '2026-11-05'));
  assert.equal(cafeJeudiVandaag(aan, '2026-11-04'), null);
  assert.equal(cafeJeudiVandaag(aan, '2026-11-06'), null);
  assert.equal(cafeJeudiVandaag({ ...aan, aan: false }, '2026-11-05'), null);
  assert.equal(cafeJeudiVandaag({ ...aan, overslaan: ['2026-11-05'] }, '2026-11-05'), null);
  assert.equal(cafeJeudiVandaag(null, '2026-11-05'), null);
});

test('een vaste kopie van de echte bronnen: geen lange streepjes, geen dubbelen per dag, alle fiscale items binnen', () => {
  const r = laadAlles(ROOT, { bron: VAST_BRON, vandaag: '2026-12-02' });
  assert.deepEqual(r.fouten.filter((f) => !/\.yaml/.test(f)), []);
  const fiscaal = r.items.filter((i) => i.herkomst.startsWith('fiscaal-'));
  assert.ok(fiscaal.every((i) => !/[—–]/.test(i.titel)), 'geen lang streepje in titels');
  const sleutels = fiscaal.map((i) => `${i.herkomst}|${JSON.stringify(i.wanneer)}|${i.titel.toLowerCase()}`);
  assert.equal(new Set(sleutels).size, sleutels.length, 'geen dubbele items op dezelfde dag');
  const t = r.tellingen.fiscaal;
  const ingelezen = t.particulier.ingelezen + t.professionnel.ingelezen + t.nederland.ingelezen;
  const samengevoegd = t.particulier.samengevoegd + t.professionnel.samengevoegd + t.nederland.samengevoegd;
  assert.equal(fiscaal.length + samengevoegd, ingelezen, 'elk ingelezen fiscaal item is aanwezig of samengevoegd');
  assert.ok(ingelezen >= 500);
});

test('feestdagen: Franse naam in de titel, toelichting na de vaste zin', () => {
  const items = feestdagItems({ metropole: { 2026: { '2026-11-11': '11 novembre', '2026-05-25': 'Lundi de Pentecôte', '2026-04-06': 'Lundi de Pâques' } } }, '2026-11-10');
  const per = Object.fromEntries(items.map((i) => [i.wanneer.datum, i]));
  assert.equal(per['2026-11-11'].titel, 'Wapenstilstand (Armistice 1918)');
  assert.match(per['2026-11-11'].tekst, /dicht\. Herdenking van het einde van de Eerste Wereldoorlog/);
  assert.match(per['2026-05-25'].tekst, /journée de solidarité/);
  assert.match(per['2026-04-06'].tekst, /dicht\.$/, 'zonder toelichting alleen de vaste zin');
  for (const i of items) assert.ok(!/[\u2013\u2014]/.test(i.titel + i.tekst));
});

test('naarJe zet de u-vorm uit externe bronnen om in je, jij en jouw', async () => {
  const { naarJe } = await import('../lib/bronnen.js');
  assert.equal(naarJe('Voorlopige aanslag 2026 aanvragen als u geen aangifte hoeft te doen'), 'Voorlopige aanslag 2026 aanvragen als je geen aangifte hoeft te doen');
  assert.equal(naarJe('Moet u wel aangifte doen, dan kan het tot het moment van uw aangifte.'), 'Moet je wel aangifte doen, dan kan het tot het moment van jouw aangifte.');
  assert.equal(naarJe('Kreeg u een aangiftebrief, dan doet u aangifte.'), 'Kreeg je een aangiftebrief, dan doe je aangifte.');
  assert.equal(naarJe('Kunt u dat? Heeft u tijd? Bent u er?'), 'Kun je dat? Heb je tijd? Ben je er?');
  assert.equal(naarJe('Raadpleeg uw belastingruimte'), 'Raadpleeg jouw belastingruimte');
  assert.equal(naarJe('Tekst zonder voornaamwoord, U.S. Naval Observatory, où est-ce, au 5 mai'), 'Tekst zonder voornaamwoord, U.S. Naval Observatory, où est-ce, au 5 mai');
});

test('Café Jeudi: een eenmalige vrijdagochtend verandert het weekritme niet en krijgt een eigen item', () => {
  const banner = { aan: true, titel: 'Café Jeudi du Matin', aanTot: '2027-01-01', datum: '2027-01-01', wekelijks: { weekdag: 5, begin: '10:00', eind: '11:00' }, overslaan: [] };
  const vast = cafeJeudiItem(banner, '2026-12-30');
  assert.equal(vast.wanneer.regel.weekdag, 4);
  assert.equal(vast.tijd, '18:00-19:30');
  const eens = cafeJeudiBijzonder(banner, '2026-12-30');
  assert.equal(eens.wanneer.datum, '2027-01-01');
  assert.equal(eens.titel, 'Café Jeudi du Matin');
  assert.equal(cafeJeudiBijzonder({ ...banner, wekelijks: { weekdag: 4, begin: '18:00', eind: '19:30' }, datum: '2027-01-07' }, 'x'), null);
  assert.equal(cafeJeudiVandaag(banner, '2027-01-01').titel, 'Café Jeudi du Matin');
});

test('Café Jeudi: alleen de donderdagen die de eigenaar op nee zette vervallen, nooit vanzelf', async () => {
  const { voorkomens } = await import('../lib/model.js');
  const { metCafeJeudiStand, kortBanner } = await import('../lib/bronnen.js');
  const banner = { aan: true, datum: '2027-02-12', wekelijks: { weekdag: 5, begin: '10:00', eind: '11:00' }, overslaan: [], vervallen: ['2026-12-31'] };
  const item = cafeJeudiItem(banner, 'x');
  assert.deepEqual(voorkomens(item.wanneer, '2026-12-24', '2027-01-07').map((o) => o.start), ['2026-12-24', '2027-01-07']);
  assert.deepEqual(voorkomens(item.wanneer, '2027-02-08', '2027-02-14').map((o) => o.start), ['2027-02-11']);
  // de live stand komt erbij; andere items blijven hetzelfde object
  const ander = { id: 'iets', wanneer: {} };
  const [a, b] = metCafeJeudiStand([item, ander], { vervallen: ['2027-02-11', 'onzin'] });
  assert.deepEqual(voorkomens(a.wanneer, '2027-02-01', '2027-02-20').map((o) => o.start), ['2027-02-04', '2027-02-18']);
  assert.equal(b, ander);
  assert.deepEqual(metCafeJeudiStand([item], null), [item]);
  assert.deepEqual(kortBanner({ aan: false }).vervallen, []);
});

test('Café Jeudi: /api/items en de agenda volgen de schakelaar live, en houden de kopie bij een storing', async () => {
  const { routeLive } = await import('../lib/api.js');
  const haal = (v) => async () => ({ ok: true, json: async () => ({ aan: false, wekelijks: { weekdag: 4, begin: '18:00', eind: '19:30' }, vervallen: v }) });
  const dagen = async (opties) => JSON.parse((await routeLive('/api/items', { id: 'cafe-jeudi', van: '2027-01-01', tot: '2027-01-31' }, {}, opties)).body).items[0].voorkomens.map((x) => x.van);
  assert.deepEqual(await dagen({ haal: haal(['2027-01-14']) }), ['2027-01-07', '2027-01-21', '2027-01-28']);
  assert.deepEqual(await dagen({ haal: async () => { throw new Error('weg'); } }), ['2027-01-07', '2027-01-14', '2027-01-21', '2027-01-28']);
  const ics = await routeLive('/ical/verenigingen.ics', {}, {}, { haal: haal(['2027-01-14']) });
  assert.match(ics.body, /EXDATE;TZID=Europe\/Paris:20270114T180000/);
});

test('verenigingsactiviteit "onder voorbehoud" is nooit bevestigd (DBCRA 12 januari)', async () => {
  const { verenigingItems, ONDER_VOORBEHOUD } = await import('../lib/bronnen.js');
  const data = { bijgewerkt: '2026-12-31', verenigingen: [{ id: 'dbcra', naam: 'DBCRA', afkorting: 'DBCRA', status: 'actief', events: [
    { datum: '2027-01-12', titel: 'DBCRA Nieuwjaarsborrel (datum onder voorbehoud)', plaats: 'niet vermeld' },
    { datum: '2027-01-14', titel: 'Nieuwjaarsreceptie', plaats: 'niet vermeld' },
  ] }] };
  const items = verenigingItems(data, '2026-12-31');
  const borrel = items.find((i) => /borrel/i.test(i.titel));
  const receptie = items.find((i) => /receptie/i.test(i.titel));
  assert.equal(borrel.datum_zeker, false);
  assert.notEqual(receptie.datum_zeker, false);
  assert.ok(ONDER_VOORBEHOUD.test('Sous réserve'));
  const { bouwEnkeleIcs } = await import('../lib/ical.js');
  const ics = bouwEnkeleIcs(borrel, '2027-01-12', { stempel: '20261231T000000Z' });
  assert.match(ics, /STATUS:TENTATIVE/);
  assert.doesNotMatch(ics, /verwachte datum/);
});
