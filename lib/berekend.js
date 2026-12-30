// Wat elk jaar terugkomt volgens een vaste regel, wordt hier berekend, zodat de kalender nooit ophoudt (30-12-2026, wens eigenaar).
// Aanleiding: in 2029 ontbraken Kerst en 14 juillet, omdat ze alleen als losse datums uit de bron kwamen.
// Een jaar dat de bron al levert, of een item dat al met de hand in data/rubrieken/ staat, gaat altijd voor.

import { pasen, plusDagen, ndeWeekdag, maakIso, formatNL } from './datum.js';

export const JAREN_VOORUIT = 10;
// Tot en met 2027 is de jaarkalender met de hand ingevuld; daarna wordt ook het lopende jaar berekend.
export const EERSTE_BEREKENDE_JAAR = 2027;

/** Wettelijke feestdagen (art. L3133-1 Code du travail; Elzas-Moezel L3134-13), in de vorm en met de namen van calendrier.api.gouv.fr. */
export function feestdagenVanJaar(jaar, gebied = 'metropole') {
  const p = pasen(jaar);
  const uit = {
    [maakIso(jaar, 1, 1)]: '1er janvier', [plusDagen(p, 1)]: 'Lundi de Pâques', [maakIso(jaar, 5, 1)]: '1er mai', [maakIso(jaar, 5, 8)]: '8 mai',
    [plusDagen(p, 39)]: 'Ascension', [plusDagen(p, 50)]: 'Lundi de Pentecôte', [maakIso(jaar, 7, 14)]: '14 juillet', [maakIso(jaar, 8, 15)]: 'Assomption',
    [maakIso(jaar, 11, 1)]: 'Toussaint', [maakIso(jaar, 11, 11)]: '11 novembre', [maakIso(jaar, 12, 25)]: 'Jour de Noël',
  };
  if (gebied === 'alsace-moselle') { uit[plusDagen(p, -2)] = 'Vendredi saint'; uit[maakIso(jaar, 12, 26)] = '2ème jour de Noël'; }
  return uit;
}

/** Vult de jaren aan die de bron (nog) niet heeft. De bron zelf wordt nooit gewijzigd. */
export function vulFeestdagenAan(data, vanaf, tot) {
  const uit = {};
  for (const gebied of ['metropole', 'alsace-moselle']) {
    uit[gebied] = { ...(data[gebied] ?? {}) };
    for (let j = vanaf; j <= tot; j++) uit[gebied][j] ??= feestdagenVanJaar(j, gebied);
  }
  return uit;
}

/** Soldes volgens het arrêté van 27 mei 2019: winter tweede woensdag van januari (eerste als die na de 12e valt), zomer laatste woensdag van juni (voorlaatste als die na de 28e valt), vier weken. */
export function soldes(jaar, seizoen) {
  let van;
  if (seizoen === 'hiver') {
    van = ndeWeekdag(jaar, 1, 3, 2);
    if (Number(van.slice(8)) > 12) van = ndeWeekdag(jaar, 1, 3, 1);
  } else {
    van = ndeWeekdag(jaar, 6, 3, -1);
    if (Number(van.slice(8)) > 28) van = plusDagen(van, -7);
  }
  return { van, tot: plusDagen(van, 27) };
}

/** Fête des mères: laatste zondag van mei, of de eerste zondag van juni als dat Pinksteren is. */
export function feteDesMeres(jaar) {
  const d = ndeWeekdag(jaar, 5, 0, -1);
  return d === plusDagen(pasen(jaar), 49) ? ndeWeekdag(jaar, 6, 0, 1) : d;
}

const vorm = (x) => ({
  tekst_je: null, tekst_u: null, groep: null, tijd: null, kleur: null, tekst_nl: null, tekst_fr: null, prioriteit: null, gesprek: false,
  aftellen_expliciet: true, toon_in_expliciet: true, status: 'vastgesteld', soort: 'datum', doelgroepen: ['iedereen'], gebied: 'heel Frankrijk',
  link: null, herkomst: 'berekend', ...x,
});
const SOLDES_BRON = 'https://www.service-public.gouv.fr/particuliers/vosdroits/F24037';

/** De berekende items per jaar, zonder ids die al met de hand zijn ingevuld. */
export function berekendeItems(vanaf, tot, bekendeIds = new Set()) {
  const uit = [];
  for (let j = vanaf; j <= tot; j++) {
    for (const [seizoen, titel, woord] of [['hiver', "Soldes d'hiver", 'wintersolden'], ['ete', "Soldes d'été", 'zomersolden']]) {
      const s = soldes(j, seizoen);
      uit.push(vorm({
        id: `soldes-${seizoen}-${j}`, titel, rubriek: 'genieten', soort: 'periode', wanneer: { type: 'periode', van: s.van, tot: s.tot }, aftellen: [7, 1],
        tekst: `De ${woord} beginnen ${formatNL(s.van)} om 8.00 uur en duren vier weken, tot en met ${formatNL(s.tot)}; in een paar departementen gelden andere data.`,
        link: SOLDES_BRON, bron: { url: SOLDES_BRON, gecontroleerd: '2026-12-30' }, toon_in: ['nieuwsbrief', 'pagina', 'infopoche'],
      }));
    }
    const m = feteDesMeres(j);
    uit.push(vorm({
      id: `fete-des-meres-${j}`, titel: 'Fête des mères in Frankrijk', rubriek: 'feestdagen', wanneer: { type: 'datum', datum: m }, aftellen: [7],
      tekst: `Moederdag in Frankrijk valt op ${formatNL(m)}, meestal later dan in Nederland.`,
      bron: { url: 'https://www.laposte.fr/fete-des-meres', gecontroleerd: '2026-12-30' }, toon_in: ['pagina', 'infopoche'],
    }));
    const pont = plusDagen(pasen(j), 40);
    uit.push(vorm({
      id: `pont-ascension-${j}`, titel: 'Pont van Ascension', rubriek: 'feestdagen', wanneer: { type: 'datum', datum: pont }, aftellen: [],
      tekst: `Veel Fransen nemen ${formatNL(pont)} vrij, de dag na Hemelvaart; reken op drukte en gesloten kantoren.`,
      bron: { url: 'https://calendrier.api.gouv.fr/jours-feries/metropole.json', gecontroleerd: '2026-12-30' }, toon_in: ['pagina', 'infopoche'],
    }));
  }
  return uit.filter((i) => !bekendeIds.has(i.id));
}
