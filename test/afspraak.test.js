// "Zet in mijn agenda": één VEVENT per losse afspraak, juiste datums, status en tijdzone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../lib/api.js';

const NU = new Date('2026-12-31T12:00:00Z');
const haal = (query) => route('/api/afspraak', query, {}, { nu: NU });
const items = () => JSON.parse(route('/api/items', { van: '2026-12-01', tot: '2027-12-31' }, {}, { nu: NU }).body).items ?? JSON.parse(route('/api/items', { van: '2026-12-01', tot: '2027-12-31' }, {}, { nu: NU }).body);
const veld = (ics, naam) => (ics.slice(ics.indexOf('BEGIN:VEVENT')).match(new RegExp(`^${naam}[;:](.*)$`, 'm')) ?? [])[1];
const aantal = (ics) => (ics.match(/BEGIN:VEVENT/g) ?? []).length;

test('AOW 21 januari: een geldige afspraak voor een hele dag, eind exclusief', () => {
  const r = haal({ id: 'aow-2027-01', datum: '2027-01-21' });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/calendar/);
  assert.match(r.headers['content-disposition'], /attachment; filename="aow-wordt-uitbetaald-2027-01-21\.ics"/);
  assert.equal(aantal(r.body), 1);
  assert.equal(veld(r.body, 'DTSTART'), 'VALUE=DATE:20270121');
  assert.equal(veld(r.body, 'DTEND'), 'VALUE=DATE:20270122');
  assert.equal(veld(r.body, 'UID'), 'aow-2027-01-2027-01-21@kalender-frankrijk');
  assert.equal(veld(r.body, 'STATUS'), 'CONFIRMED');
  assert.ok(r.body.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!r.body.includes('RRULE'));
});

test('kerstvakantie: de dag waarop de school weer begint telt niet mee', () => {
  const r = haal({ id: 'school-vacances-de-noel-2026-12-19-abc', datum: '2026-12-19' });
  assert.equal(r.status, 200);
  assert.equal(veld(r.body, 'DTSTART'), 'VALUE=DATE:20261219');
  assert.equal(veld(r.body, 'DTEND'), 'VALUE=DATE:20270104'); // exclusief: laatste vrije dag is 3 januari
});

test('wintervakantie zone C: hervatting op 22 februari valt erbuiten', () => {
  const r = haal({ id: 'school-vacances-d-hiver-2027-02-06-c', datum: '2027-02-06' });
  assert.equal(r.status, 200);
  assert.equal(veld(r.body, 'DTEND'), 'VALUE=DATE:20270222');
});

test('Café Jeudi: precies één bijeenkomst, met tijdzone Parijs en zonder herhaling', () => {
  const r = haal({ id: 'cafe-jeudi', datum: '2027-01-14' });
  assert.equal(r.status, 200, r.body);
  assert.equal(aantal(r.body), 1);
  assert.ok(!r.body.slice(r.body.indexOf('BEGIN:VEVENT')).includes('RRULE')); // VTIMEZONE heeft wel regels
  assert.equal(veld(r.body, 'DTSTART'), 'TZID=Europe/Paris:20270114T180000');
  assert.equal(veld(r.body, 'DTEND'), 'TZID=Europe/Paris:20270114T193000');
  assert.ok(r.body.includes('BEGIN:VTIMEZONE') && r.body.includes('TZID:Europe/Paris'));
});

test('Café Jeudi in de zomertijd: zelfde lokale tijd, de tijdzone regelt de verschuiving', () => {
  const r = haal({ id: 'cafe-jeudi', datum: '2027-07-15' });
  assert.equal(veld(r.body, 'DTSTART'), 'TZID=Europe/Paris:20270715T180000');
});

test('verwachte datum (Agirc-Arrco februari) wordt nooit CONFIRMED', () => {
  const r = haal({ id: 'agirc-arrco-2027-02', datum: '2027-02-01' });
  assert.equal(veld(r.body, 'STATUS'), 'TENTATIVE');
  assert.match(r.body, /nog niet bevestigd/);
  assert.ok(!r.body.includes('REFRESH-INTERVAL'));
});

test('geen enkel item met datum_zeker nee of te_verifieren staat in een feed als CONFIRMED', () => {
  const ics = route('/ical/alles.ics', {}, {}, { nu: NU }).body;
  const events = ics.split('BEGIN:VEVENT').slice(1);
  const fout = events.filter((e) => /\((?:te verifiëren|verwachte datum|waarschijnlijke datum)\)/.test(e.replace(/\r\n /g, '')) && /STATUS:CONFIRMED/.test(e));
  assert.equal(fout.length, 0, fout.slice(0, 2).join('\n---\n'));
});

test('onbekende afspraak of verkeerde dag geeft een nette 404, ongeldige datum 400', () => {
  assert.equal(haal({ id: 'bestaat-niet', datum: '2027-01-21' }).status, 404);
  assert.equal(haal({ id: 'aow-2027-01', datum: '2027-01-22' }).status, 404);
  assert.equal(haal({ id: 'aow-2027-01', datum: '2027-13-40' }).status, 400);
});

test('accenten, komma en puntkomma worden goed ontsnapt en lange regels gevouwen', () => {
  const r = haal({ id: 'basispensioen-carsat-am-2027-01', datum: '2027-01-04' });
  for (const regel of r.body.split('\r\n')) assert.ok(Buffer.byteLength(regel) <= 75, regel);
  const desc = r.body.replace(/\r\n /g, '').match(/^DESCRIPTION:(.*)$/m)[1];
  assert.ok(!/[^\\][,;]/.test(desc.replace(/\\[,;n\\]/g, '')));
});
