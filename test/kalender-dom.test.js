// De pagina /kalender in jsdom, met een vaste klok en vaste items (nooit data/bron).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { dagInhoud } from '../public/kalender/kalender-weergave.js';

// jsdom is een ontwikkelpakket: waar het ontbreekt (npm ci --omit=dev) slaan de schermtests over
const jsdom = await import('jsdom').catch(() => null);
const overslaan = jsdom ? false : 'jsdom niet geïnstalleerd';

const item = (id, titel, van, tot = van) => ({ id, titel, rubriek: 'buiten', gebied: 'heel Frankrijk', voorkomens: [{ van, tot }] });
const ITEMS = [
  item('drukte', 'Drukte op de weg', '2026-12-23', '2027-01-03'),
  item('ft', 'Sluiting actualisatie France Travail', '2026-12-28', '2027-01-15'),
  item('nieuwjaar', 'Nieuwjaarsdag', '2027-01-01'),
  item('vijftien', 'Iets op de vijftiende', '2027-01-15'),
  item('later', 'Afspraak op de 21e', '2027-01-21'),
  item('maart', 'Iets in april', '2027-04-10'),
];

let nr = 0;
const wacht = () => new Promise((ok) => setImmediate(ok));
async function uit() { for (let i = 0; i < 20; i++) await wacht(); }

async function open({ adres = '/kalender', breedte = 1280, mislukt = () => false, verhalen = {}, geo = null, items = ITEMS } = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T12:00:00Z') });
  const dom = new jsdom.JSDOM('<!doctype html><body><div id="kalender"></div></body>', { url: 'https://kalender.test' + adres });
  const w = dom.window;
  const berichten = [];
  Object.defineProperty(w, 'innerWidth', { value: breedte, configurable: true });
  Object.defineProperty(w, 'parent', { value: { postMessage: (m) => berichten.push(m) }, configurable: true });
  w.scrollTo = () => {};
  globalThis.window = w;
  globalThis.document = w.document;
  globalThis.fetch = async (url) => {
    if (mislukt(url)) return { ok: false, status: 500 };
    if (url.includes('geo.api.gouv.fr')) { if (!geo) return { ok: false, status: 503 }; return { ok: true, json: async () => geo(url) }; }
    if (url.includes('/api/departementen')) return { ok: true, json: async () => ({ centra: { 24: [44.95, 0.72], 47: [44.37, 0.46], 13: [43.54, 5.09] } }) };
    if (url.includes('/api/verhalen')) { const m = /maand=(\d{4}-\d{2})/.exec(url)[1]; return { ok: true, json: async () => ({ maand: m, dagen: verhalen[m] ?? {} }) }; }
    return { ok: true, json: async () => (url.includes('rubrieken') ? [{ id: 'buiten', naam: 'Buiten', kleur: '#2f6b3d' }] : { items: structuredClone(items) }) };
  };
  await import('../public/kalender/kalender.js?n=' + (nr += 1));
  await uit();
  const q = (sel) => w.document.querySelector(sel);
  const alle = (sel) => [...w.document.querySelectorAll(sel)];
  const klik = async (el) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await uit(); };
  const toets = async (el, key) => { el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await uit(); };
  const knop = (tekst) => alle('button').find((b) => b.textContent === tekst);
  const gekozen = () => berichten.filter((b) => b.type === 'kalender-gekozen').map((b) => b.datum);
  return { w, q, alle, klik, toets, knop, gekozen };
}

test('dagInhoud: begint vandaag, loopt ook, en elk onderwerp één keer', () => {
  const dubbel = item('drukte2', 'Drukte op de weg', '2026-12-23', '2027-01-03');
  const uitkomst = dagInhoud(ITEMS.concat(dubbel), '2027-01-01');
  assert.deepEqual(uitkomst.vandaag.map((e) => e.item.id), ['nieuwjaar']);
  assert.deepEqual(uitkomst.looptOok.map((e) => e.item.id), ['drukte', 'ft']);
});

for (const breedte of [1280, 390]) {
  const blok = breedte > 700 ? '.kal-daglijst' : '.kal-lijst';
  test(`2 januari toont Drukte op de weg, open omdat er verder niets is (${breedte})`, { skip: overslaan }, async () => {
    const k = await open({ adres: '/kalender?dag=2027-01-02', breedte });
    const titels = k.alle(blok + ' .kal-loopt[open] .kal-rijtitel').map((e) => e.textContent);
    assert.ok(titels.includes('Drukte op de weg'));
  });
  test(`15 januari: de sluiting van France Travail staat onder Loopt ook, ingeklapt (${breedte})`, { skip: overslaan }, async () => {
    const k = await open({ adres: '/kalender?dag=2027-01-15', breedte });
    let d;
    if (breedte > 700) d = k.q(blok + ' .kal-loopt');
    else for (d = k.q('[data-dag="2027-01-15"]'); d && !d.matches('.kal-loopt'); d = d.nextElementSibling);
    assert.ok(d.textContent.includes('France Travail'));
    assert.equal(d.open, false);
    assert.equal(d.querySelector('summary').textContent, 'Loopt ook (1)');
  });
}

test('telefoon: een afspraak van 21 januari kiezen zet de dag, meldt hem en Week toont 18 tot 24 januari', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-02', breedte: 390 });
  await k.klik(k.alle('.kal-lijst .kal-rij').find((r) => r.textContent.includes('21e')));
  assert.equal(k.gekozen().at(-1), '2027-01-21');
  assert.equal(k.w.location.search, '?dag=2027-01-21');
  assert.equal(k.q('.kal-dagtitel-gekozen').getAttribute('data-dag'), '2027-01-21');
  await k.klik(k.knop('Week'));
  assert.equal(k.q('.kal-titel').textContent, '18 tot 24 januari');
});

test('bladeren kiest de eerste dag van de maand, of vandaag, en meldt die', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender', breedte: 1280 });
  await k.klik(k.q('[aria-label="Volgende maand"]'));
  assert.equal(k.gekozen().at(-1), '2027-01-01');
  assert.equal(k.w.location.search, '?dag=2027-01-01');
  await k.klik(k.q('[aria-label="Vorige maand"]'));
  assert.equal(k.gekozen().at(-1), '2026-12-31');
});

test('toetsenbord: focus volgt de pijl, en na een maandwissel heeft precies één datum tabindex 0', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-31' });
  k.q('[data-datum="2027-01-31"]').focus();
  await k.toets(k.w.document.activeElement, 'ArrowRight');
  assert.equal(k.w.document.activeElement.getAttribute('data-datum'), '2027-02-01');
  assert.deepEqual(k.alle('.kal-rooster [tabindex="0"]').map((e) => e.getAttribute('data-datum')), ['2027-02-01']);
});

test('een afspraak in het rooster is een eigen knop: openen kiest geen datum in plaats van de afspraak', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-02' });
  const mini = k.alle('.kal-mini').find((m) => m.title === 'Afspraak op de 21e');
  assert.equal(mini.closest('[role="button"]'), null);
  await k.toets(mini, 'Enter'); // de cel vangt de toets niet meer weg
  await k.klik(mini);
  assert.equal(k.q('.kal-daglijst .kal-detail-titel').textContent, 'Afspraak op de 21e');
});

test('een mislukte maand blokkeert een al geladen maand niet', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender', mislukt: (u) => u.includes('van=2027-03') });
  for (let i = 0; i < 3; i++) await k.klik(k.q('[aria-label="Volgende maand"]'));
  assert.ok(k.q('.kal-melding'));
  await k.klik(k.q('[aria-label="Vorige maand"]'));
  assert.equal(k.q('.kal-melding'), null);
  assert.ok(k.q('.kal-rooster'));
});

test('weergave Lijst: volledige lijst per dag zonder raster', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-02' });
  await k.klik(k.knop('Lijst'));
  assert.ok(k.q('#kalender').classList.contains('kal-als-lijst'));
  assert.equal(k.q('.kal-rooster'), null);
  assert.ok(k.q('.kal-lijst .kal-rij'));
});

test('Zet in mijn agenda: de knop in het detail wijst naar precies dit voorkomen', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-21', breedte: 390 });
  const rij = k.alle('.kal-rij').find((r) => r.textContent.includes('Afspraak op de 21e'));
  await k.klik(rij);
  const a = k.q('a.kal-ics');
  assert.ok(a, 'knop ontbreekt');
  assert.equal(a.getAttribute('href'), '/api/afspraak?id=later&datum=2027-01-21');
  assert.equal(a.textContent, 'Zet in mijn agenda');
  assert.match(k.q('.kal-ics-uitleg').textContent, /eenmalig/);
});

test('abonnement: het adres staat in een kopieerbaar veld', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender', breedte: 1280 });
  const veld = k.q('.kal-abo-adres');
  assert.ok(veld);
  assert.equal(veld.getAttribute('value'), 'https://kalender.test/ical/alles.ics');
  assert.ok(k.knop('Kopieer adres'));
});

const VERHAAL = { primair: { id: 'verhaal-2027-01-06-driekoningen', kop: 'De galette des rois', opening: 'Wie de boon vindt, is koning.', tekst: 'Eerste alinea.\n\nTweede alinea.', bronnen: [{ houder: 'Testbron', url: 'https://voorbeeld.invalid/' }] }, ook: [] };
for (const breedte of [1280, 390]) {
  test(`Vandaag in Frankrijk: het dagverhaal staat in het dagblok, de rest achter Lees verder (${breedte})`, { skip: overslaan }, async () => {
    const k = await open({ adres: '/kalender?dag=2027-01-06', breedte, verhalen: { '2027-01': { '2027-01-06': VERHAAL } } });
    const vak = breedte > 700 ? '.kal-daglijst' : '.kal-lijst'; // beide worden gebouwd, CSS toont er één
    const blok = k.q(vak + ' .kal-verhaal');
    assert.ok(blok, 'geen verhaal');
    assert.match(blok.textContent, /De galette des rois/);
    assert.match(blok.textContent, /Wie de boon vindt/);
    const meer = blok.querySelector('details');
    assert.equal(meer.open, false);
    assert.equal(meer.querySelectorAll('.kal-verhaal-alinea').length, 2);
    assert.equal(k.alle(vak + ' .kal-verhaal').length, 1); // één keer in het zichtbare vak
  });
}
test('zonder verhaal of bij een fout: geen leeg blok, de kalender werkt gewoon', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-06', mislukt: (u) => u.includes('/api/verhalen') });
  assert.equal(k.q('.kal-verhaal'), null);
  assert.ok(k.q('.kal-daglijst'));
});

test('dagbanner met Morgen: knop naar de aangekondigde dag (5 januari leidt naar 6 januari)', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-05', breedte: 1280 });
  const stuur = async (data, origin = 'https://www.nederlanders.fr') => {
    k.w.dispatchEvent(new k.w.MessageEvent('message', { data, origin, source: k.w.parent }));
    await uit();
  };
  await stuur({ type: 'nlfr-dagbanner', dag: '2027-01-05', src: 'https://www.nederlanders.fr/dagbanners/driekoningen.svg', alt: 'Driekoningen', regel: 'Morgen · Driekoningen', naam: 'Driekoningen', doel: '2027-01-06' });
  const knop = k.q('.kal-daglijst .kal-dagbanner-sprong');
  assert.ok(knop, 'geen sprongknop');
  assert.equal(knop.textContent, 'Naar woensdag 6 januari ›');
  await k.klik(knop);
  assert.ok(k.gekozen().includes('2027-01-06'));
  assert.match(k.q('.kal-daglijst .kal-dagtitel').textContent, /6 januari/);
  // een doel van buiten (andere herkomst) of ver weg wordt genegeerd
  await stuur({ type: 'nlfr-dagbanner', dag: '2027-01-06', src: 'https://www.nederlanders.fr/dagbanners/x.svg', doel: '2027-05-01' });
  assert.equal(k.q('.kal-daglijst .kal-dagbanner-sprong'), null);
});

const GEM = (nom, code, dep, lon, lat) => ({ nom, code, codeDepartement: dep, departement: { nom: dep }, region: { nom: 'Nouvelle-Aquitaine' }, centre: { type: 'Point', coordinates: [lon, lat] } });
const REGIO_ITEMS = [
  { id: 'belasting', titel: 'Belastingdag', rubriek: 'fiscaal', gebied: 'heel Frankrijk', voorkomens: [{ van: '2027-01-21', tot: '2027-01-21' }] },
  { id: 'hier', titel: 'Boules in de Dordogne', rubriek: 'verenigingen', gebied: ['24'], voorkomens: [{ van: '2027-01-21', tot: '2027-01-21' }] },
  { id: 'ver', titel: 'Feest in de Provence', rubriek: 'verenigingen', gebied: ['13'], voorkomens: [{ van: '2027-01-21', tot: '2027-01-21' }] },
  { id: 'online', titel: 'Online praatje', rubriek: 'verenigingen', gebied: 'heel Frankrijk', link: 'https://meet.google.com/x', voorkomens: [{ van: '2027-01-21', tot: '2027-01-21' }] },
  { id: 'onbekend', titel: 'Borrel ergens', rubriek: 'verenigingen', herkomst: 'verenigingen', gebied: 'heel Frankrijk', voorkomens: [{ van: '2027-01-21', tot: '2027-01-21' }] },
];
const titels = (k) => k.alle('.kal-daglijst .kal-rijtitel').map((e) => e.textContent).sort();

test('Mijn omgeving: postcode met meer gemeenten, kiezen, straal, en terug naar Heel Frankrijk', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-21', items: REGIO_ITEMS, geo: (url) => (url.includes('codePostal=24200') ? [GEM('Sarlat-la-Canéda', '24520', '24', 1.22, 44.89), GEM('Saint-André-d\u0027Allas', '24387', '24', 1.15, 44.86)] : []) });
  assert.equal(titels(k).length, 5);
  const veld = k.q('.kal-omg-veld');
  veld.value = '24200'; veld.dispatchEvent(new k.w.Event('input', { bubbles: true }));
  await k.klik(k.knop('Zoek'));
  assert.match(k.q('.kal-omg').textContent, /Kies de jouwe/);
  await k.klik(k.alle('.kal-omg .kal-chip').find((b) => b.textContent.startsWith('Sarlat')));
  assert.match(k.q('.kal-omg-plaats').textContent, /Sarlat-la-Canéda \(24200\)/);
  assert.deepEqual(titels(k), ['Belastingdag', 'Boules in de Dordogne', 'Online praatje']); // landelijk blijft, ver weg en onbekend vallen weg
  assert.match(k.q('.kal-daglijst').textContent, /In jouw departement/);
  await k.klik(k.knop('Heel Frankrijk'));
  assert.equal(titels(k).length, 5);
  assert.ok(k.q('.kal-omg-veld'));
});
test('Mijn omgeving: onbekende plaats en een uitgevallen gemeentedienst laten de kalender intact', { skip: overslaan }, async () => {
  const k = await open({ adres: '/kalender?dag=2027-01-21', items: REGIO_ITEMS, geo: () => [] });
  const veld = k.q('.kal-omg-veld');
  veld.value = 'Nergensdorp'; veld.dispatchEvent(new k.w.Event('input', { bubbles: true }));
  await k.klik(k.knop('Zoek'));
  assert.match(k.q('.kal-omg-melding').textContent, /vonden we niet/);
  assert.equal(titels(k).length, 5);
  const k2 = await open({ adres: '/kalender?dag=2027-01-21', items: REGIO_ITEMS, geo: null });
  const v2 = k2.q('.kal-omg-veld');
  v2.value = '24200'; v2.dispatchEvent(new k2.w.Event('input', { bubbles: true }));
  await k2.klik(k2.knop('Zoek'));
  assert.match(k2.q('.kal-omg-melding').textContent, /niet bereikbaar/);
  assert.equal(titels(k2).length, 5);
});
