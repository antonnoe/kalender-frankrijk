// Jaarcontrole en redactionele inventaris, met de hand te draaien (geen geplande taak, geen netwerk).
//   node scripts/jaarcontrole.js 2027 [--banners pad/naar/nlfr-v2/lib/app/dagbanner-dagen.json] [--uit map]
// Schrijft in --uit (standaard docs/):
//   KALENDER-REDACTIONELE-INVENTARIS-<jaar>.json   per dag: banner, items, bronnen, verhaal, ontbrekend, tegenstrijdig
//   JAARCONTROLE-<jaar>.md                          uitzonderingen met datum en bron, om voor de jaarwisseling na te lopen
// Leest alleen de eigen data (data/rubrieken, data/verhalen en de laatste kopie van de bronnen in data/bron).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { laadAlles, ROOT } from '../lib/laden.js';
import { voorkomens } from '../lib/model.js';
import { plusDagen, verschilDagen } from '../lib/datum.js';
import { laadVerhalen, verhalenVoorDag } from '../lib/verhalen.js';

const args = process.argv.slice(2);
const opt = (n, std) => { const i = args.indexOf(n); if (i < 0) return std; const v = args[i + 1]; args.splice(i, 2); return v; };
const bannerPad = opt('--banners', null);
const uit = opt('--uit', join(ROOT, 'docs'));
const jaar = Number(args[0] ?? new Date().getFullYear() + 1);
const van = `${jaar}-01-01`; const tot = `${jaar}-12-31`;
const vandaag = new Date().toISOString().slice(0, 10);

const res = laadAlles(ROOT, { vandaag: `${jaar - 1}-12-31` });
const verhalen = laadVerhalen(ROOT, { itemIds: new Set(res.items.map((i) => i.id)) }).verhalen;
const banners = bannerPad && existsSync(bannerPad) ? JSON.parse(readFileSync(bannerPad, 'utf8')) : {};
const PRAKTISCH = new Set(['fiscaal', 'uitkeringen', 'school', 'stemmen', 'wonen', 'zorg']);
const CULTUREEL = new Set(['feestdagen', 'genieten', 'buiten', 'moestuin', 'verenigingen']);

// voorkomens per dag (begint) en lopend
const begint = {}; const loopt = {};
for (const i of res.items) {
  if (i.soort === 'banner') continue;
  for (const o of voorkomens(i.wanneer, plusDagen(van, -400), tot)) {
    if (o.end < van || o.start > tot) continue;
    for (let d = o.start < van ? van : o.start; d <= o.end && d <= tot; d = plusDagen(d, 1)) {
      const doel = d === o.start ? begint : loopt;
      (doel[d] ??= []).push(i);
    }
  }
}
const kort = (i) => ({ id: i.id, titel: i.titel, rubriek: i.rubriek, status: i.status, datum_zeker: i.datum_zeker !== false, bron: i.bron?.url ?? null, gecontroleerd: i.bron?.gecontroleerd ?? null });

const dagen = [];
const tel = { dagen: 0, metVerhaal: 0, metVerhaalConcept: 0, zonderNieuwBegin: 0, alleenLopend: 0, leeg: 0, bannerZonderKoppeling: 0, metBanner: 0 };
for (let d = van; d <= tot; d = plusDagen(d, 1)) {
  tel.dagen++;
  const b = begint[d] ?? []; const l = loopt[d] ?? [];
  const banner = banners[d] ?? null;
  const v = verhalenVoorDag(verhalen, d, { concept: true });
  const ontbrekend = []; const tegenstrijdig = []; const naTeKijken = [];
  if (!v.primair) ontbrekend.push('geen dagverhaal');
  else if (v.primair.status !== 'gecontroleerd') ontbrekend.push(`dagverhaal ${v.primair.id} staat op ${v.primair.status}`);
  if (v.primair?.status === 'gecontroleerd') tel.metVerhaal++; else if (v.primair) tel.metVerhaalConcept++;
  if (!b.length) tel.zonderNieuwBegin++;
  if (!b.length && l.length) tel.alleenLopend++;
  if (!b.length && !l.length && !v.primair) tel.leeg++;
  if (banner) {
    tel.metBanner++;
    // sluit de banner aan op iets in de kalender? (zelfde dag of de aangekondigde dag, een woord van 5+ letters uit de titel)
    const woorden = String(banner.titel).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]{5,}/g) ?? [];
    const stap = banner.label === 'Morgen' ? 1 : banner.label === 'Nog een week' ? 7 : 0;
    const doelDag = stap ? plusDagen(d, stap) : d;
    const kandidaten = [...(begint[doelDag] ?? []), ...(loopt[doelDag] ?? []), ...(begint[d] ?? [])];
    const raak = kandidaten.some((i) => woorden.some((w) => String(i.titel + ' ' + i.tekst).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(w)));
    if (!raak && !v.primair) { tel.bannerZonderKoppeling++; ontbrekend.push('dagbanner sluit niet aan op een kalenderitem of dagverhaal'); }
    const woordenVan = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]{5,}/g) ?? [];
    if (stap && banners[doelDag] && !woordenVan(banners[doelDag].titel).some((w) => woorden.includes(w))) naTeKijken.push(`banner zegt ${banner.label} (${doelDag}), maar de banner van ${doelDag} gaat over "${banners[doelDag].titel}"`);
  } else if (bannerPad) ontbrekend.push('geen dagbanner');
  for (const i of b) {
    if (i.datum_zeker === false || i.status === 'te_verifieren') tegenstrijdig.push(`${i.id}: datum nog niet bevestigd`);
    if (/waarschijnlijk/i.test(i.titel) && i.datum_zeker !== false) tegenstrijdig.push(`${i.id}: titel zegt waarschijnlijk, datum_zeker staat op ja`);
  }
  dagen.push({
    datum: d,
    banner: banner ? { label: banner.label, titel: banner.titel, tekst: banner.tekst, illustratie: banner.beeld } : null,
    cultureel: b.filter((i) => CULTUREEL.has(i.rubriek)).map(kort),
    praktisch: b.filter((i) => PRAKTISCH.has(i.rubriek)).map(kort),
    loopt_ook: l.map((i) => ({ id: i.id, titel: i.titel, rubriek: i.rubriek })),
    bronnen: [...new Set([...b, ...l].map((i) => i.bron?.url).filter(Boolean))],
    dagverhaal: v.primair ? { id: v.primair.id, kop: v.primair.kop, status: v.primair.status, bronnen: v.primair.bronnen.map((x) => x.url) } : null,
    extra_verhalen: v.ook.map((x) => x.id),
    ontbrekend, tegenstrijdig, na_te_kijken: naTeKijken,
  });
}

// reeksen: verwacht aantal per jaar
const reeks = (naam, filter, verwacht, wie) => {
  const n = res.items.filter(filter).reduce((s, i) => s + voorkomens(i.wanneer, van, tot).filter((o) => o.start >= van && o.start <= tot).length, 0);
  return { naam, aantal: n, verwacht, wie, ok: n >= verwacht };
};
const reeksen = [
  reeks('AOW-betaaldagen (SVB)', (i) => /^AOW wordt uitbetaald$/i.test(i.titel), 12, 'SVB, svb.nl/nl/aow/betaling-aow'),
  reeks('Basispensioen Assurance retraite', (i) => i.groep === 'basispensioen-cnav', 12, 'Assurance retraite, lassuranceretraite.fr'),
  reeks('Basispensioen Carsat Alsace-Moselle', (i) => i.groep === 'basispensioen-carsat-am', 12, 'Assurance retraite (Carsat Alsace-Moselle)'),
  reeks('Agirc-Arrco (aanvullend pensioen)', (i) => i.groep === 'agirc-arrco', 12, 'Agirc-Arrco, agirc-arrco.fr'),
  reeks('France Travail: sluiting actualisatie', (i) => /^france-travail-.*-sluiting$/.test(i.id), 12, 'France Travail, francetravail.fr'),
  reeks('Wettelijke feestdagen Frankrijk', (i) => i.herkomst === 'feestdagen', 11, 'calendrier.api.gouv.fr'),
  reeks('Schoolvakanties', (i) => i.herkomst === 'schoolvakanties', 5, 'Éducation nationale, data.education.gouv.fr'),
];
// aanvulling tegenover feed: zelfde titel in dezelfde maand op een andere dag = conflict
const conflicten = [];
for (const a of res.items.filter((i) => i.aanvulling)) {
  for (const o of voorkomens(a.wanneer, van, tot)) {
    const maand = o.start.slice(0, 7);
    for (const f of res.items.filter((i) => i.herkomst !== 'eigen' && i.titel.toLowerCase() === a.titel.toLowerCase())) {
      for (const p of voorkomens(f.wanneer, `${maand}-01`, `${maand}-31`)) if (p.start !== o.start) conflicten.push(`${a.id} zegt ${o.start}, de feed (${f.herkomst}) zegt ${p.start}`);
    }
  }
}
const onzeker = res.items.filter((i) => (i.datum_zeker === false || i.status === 'te_verifieren') && voorkomens(i.wanneer, van, tot).length);
const oudeBron = res.items.filter((i) => i.herkomst === 'eigen' && i.bron?.gecontroleerd && verschilDagen(vandaag, i.bron.gecontroleerd) > 365 && voorkomens(i.wanneer, van, tot).length);
const bronStatus = Object.entries(res.status ?? {}).map(([k, s]) => ({ bron: k, laatst_geslaagd: s.laatst_geslaagd ?? null, melding: s.melding ?? null }));
const zonderPlek = res.items.filter((i) => (i.rubriek === 'verenigingen' || i.herkomst === 'verenigingen') && voorkomens(i.wanneer, van, tot).length);
const metPlek = zonderPlek.filter((i) => Array.isArray(i.gebied) && i.gebied.some((g) => /^(\d{2,3}|2[AB])$/.test(g)));
const metWerkgebied = zonderPlek.filter((i) => !metPlek.includes(i) && i.werkgebied?.length);

const inventaris = {
  jaar, gemaakt_op: vandaag, gegevensmoment: Object.fromEntries(bronStatus.map((b) => [b.bron, b.laatst_geslaagd])),
  uitleg: 'Per dag: dagbanner van Nederlanders.fr (teaser), kalenderitems die die dag beginnen (cultureel en praktisch), wat al loopt, bronnen, het dagverhaal (data/verhalen) en wat ontbreekt of elkaar tegenspreekt. Alleen gegevens uit de eigen bestanden, geen persoonsgegevens.',
  tellingen: tel, reeksen, dagen,
};
writeFileSync(join(uit, `KALENDER-REDACTIONELE-INVENTARIS-${jaar}.json`), JSON.stringify(inventaris, null, 1) + '\n');

const r = [];
r.push(`# Jaarcontrole ${jaar}`, '', `Gemaakt op ${vandaag} met \`node scripts/jaarcontrole.js ${jaar}${bannerPad ? ' --banners ...' : ''}\`. Alleen de eigen bestanden; een opgehaalde feed bewijst geen volledigheid.`, '');
r.push('## Dagen', '', `- Dagen: ${tel.dagen}`, `- Met een gecontroleerd dagverhaal: ${tel.metVerhaal} (concept: ${tel.metVerhaalConcept})`, `- Zonder iets dat die dag begint: ${tel.zonderNieuwBegin} (geen fout als er iets loopt of een verhaal is)`, `- Alleen lopende perioden: ${tel.alleenLopend}`, `- Echt leeg (niets begint, niets loopt, geen verhaal): ${tel.leeg}`, `- Met een dagbanner: ${tel.metBanner}; banner zonder aansluiting op item of verhaal: ${tel.bannerZonderKoppeling}`, '');
r.push('## Praktische reeksen', '', '| Reeks | Aantal | Verwacht | Wie publiceert |', '|---|---|---|---|');
for (const x of reeksen) r.push(`| ${x.naam} | ${x.aantal} | ${x.verwacht} | ${x.wie} |${x.ok ? '' : ' **ONVOLLEDIG**'}`);
r.push('', '## Aanvulling tegenover externe feed', '', conflicten.length ? conflicten.map((c) => `- ${c}`).join('\n') : '- Geen verschillen.', '');
r.push('## Nog niet bevestigde datums', '', ...onzeker.map((i) => `- ${voorkomens(i.wanneer, van, tot)[0]?.start} ${i.titel} (${i.id}); bron ${i.bron?.url ?? 'geen'}`), '');
r.push('## Bron ouder dan een jaar niet nagekeken', '', oudeBron.length ? oudeBron.map((i) => `- ${i.id}: laatst gecontroleerd ${i.bron.gecontroleerd}`).join('\n') : '- Geen.', '');
r.push('## Bronnen (laatste geslaagde ophaling)', '', ...bronStatus.map((b) => `- ${b.bron}: ${b.laatst_geslaagd ?? 'nooit'}${b.melding ? `, ${b.melding}` : ''}`), '');
r.push('## Verenigingsactiviteiten en locatie', '', `- In ${jaar}: ${zonderPlek.length} activiteiten van verenigingen (stand van de laatste kopie).`, `- Met een departement uit de postcode in de bron: ${metPlek.length}.`, `- Alleen met het werkgebied van de vereniging (geen plek van de activiteit): ${metWerkgebied.length}.`, `- Met een precieze plek (coördinaten) voor een echte afstand: 0. De bron levert die niet.`, '');
r.push('## Banner kondigt iets aan dat de dag erna anders heet (met de hand nakijken)', '', ...dagen.filter((d) => d.na_te_kijken.length).map((d) => `- ${d.datum}: ${d.na_te_kijken.join('; ')}`), '');
r.push('## Dagen met tegenstrijdigheden', '', ...dagen.filter((d) => d.tegenstrijdig.length).slice(0, 200).map((d) => `- ${d.datum}: ${d.tegenstrijdig.join('; ')}`), '');
writeFileSync(join(uit, `JAARCONTROLE-${jaar}.md`), r.join('\n') + '\n');
console.log(`Inventaris en jaarcontrole ${jaar} geschreven in ${uit}. Echt lege dagen: ${tel.leeg}. Onvolledige reeksen: ${reeksen.filter((x) => !x.ok).map((x) => x.naam).join(', ') || 'geen'}.`);
