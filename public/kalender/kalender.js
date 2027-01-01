/*
 * Kalender Frankrijk, /kalender: een kalenderweergave bedoeld voor een iframe op een pagina
 * van Nederlanders.fr. Zelfstandig: geen afhankelijkheden, geen opslag in de browser, geen
 * eigen kop, menu of voettekst. Leest alleen de openbare API van deze repo (dezelfde bron als
 * de pagina op Infofrankrijk en InfoPoche). Alle tekst uit de API gaat via textContent, nooit
 * als HTML ingevoegd.
 */
import {
  lees, plus, weekStart, weekEind, maandStart, maandEind, verschuifMaand, vandaagParijs,
  maandDagen, weekDagen, filterPerRubriek, dagenMetItems, rubriekenMetItems,
  schakelRubriek, bepaalWeergave, paneelNaIndex, leesMeerTekst, leesDagParam, dagInhoud, vergelijk,
  STRALEN, regioOordeel, gemeenteKeuze, omgevingVraag,
} from './kalender-weergave.js';

(function () {
  'use strict';

  var API = '';
  var TIMEOUT_MS = 8000;
  var MAX_IN_CEL_MAAND = 3;
  var MAX_IN_CEL_WEEK = 10;

  var DAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  var DAG_KORT = ['MA', 'DI', 'WO', 'DO', 'VR', 'ZA', 'ZO'];
  var MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  var KORT = {
    fiscaal: 'Fiscaal', uitkeringen: 'Uitkeringen', feestdagen: 'Feestdagen', school: 'School', wonen: 'Wonen',
    buiten: 'Buiten', zorg: 'Zorg', stemmen: 'Stemmen', genieten: 'Tradities', verenigingen: 'Verenigingen', moestuin: 'Moestuin',
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dagMaand(iso, metJaar) { var x = lees(iso); return x.d + ' ' + MAANDEN[x.m - 1] + (metJaar ? ' ' + x.j : ''); }
  function dagNaam(iso) { var x = lees(iso); return DAGEN[(new Date(Date.UTC(x.j, x.m - 1, x.d)).getUTCDay() + 6) % 7]; }
  function dagLabel(iso) { return dagNaam(iso) + ' ' + dagMaand(iso, true); }
  function datumNl(iso) { var x = lees(iso); return pad2(x.d) + '-' + pad2(x.m) + '-' + x.j; }
  function schoon(t) { return String(t == null ? '' : t); }
  function veiligeUrl(u) { return typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u) ? u : null; }
  function isHeelFrankrijk(g) { var t = Array.isArray(g) ? g.join(', ') : g; return (t || 'heel Frankrijk').toLowerCase() === 'heel frankrijk'; }
  function gebiedTekst(g) { var t = Array.isArray(g) ? g.join(', ') : g; return t || 'heel Frankrijk'; }

  function h(tag, p, kids) {
    var e = document.createElement(tag);
    for (var k in p) {
      if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
      var v = p[k];
      if (v == null || v === false) continue;
      if (k === 'klas') e.className = v;
      else if (k === 'tekst') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  function externeLink(url, tekst, klas) {
    return h('a', { klas: klas, href: url, target: '_blank', rel: 'noopener', tekst: tekst });
  }

  function haalJson(url) {
    return new Promise(function (ok, mis) {
      var ac = typeof AbortController === 'function' ? new AbortController() : null;
      var klaar = false;
      var timer = setTimeout(function () { if (!klaar) { klaar = true; if (ac) ac.abort(); mis(new Error('time-out')); } }, TIMEOUT_MS);
      fetch(url, { credentials: 'same-origin', signal: ac ? ac.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
        .then(function (j) { if (!klaar) { klaar = true; clearTimeout(timer); ok(j); } })
        .catch(function (e) { if (!klaar) { klaar = true; clearTimeout(timer); mis(e); } });
    });
  }

  var vandaag = vandaagParijs();
  var gevraagd = leesDagParam(window.location.search, vandaag); /* ?dag=, anders null */
  var s = {
    weergave: 'maand',
    anker: gevraagd || vandaag,
    gekozen: gevraagd || vandaag,
    aan: [],
    open: null,
    openDag: null, /* in welk dagblok het geopende item staat: een periode staat in meer blokken */
    loopt: {}, /* per datum: heeft de bezoeker "Loopt ook" open of dicht gezet */
    toonKeuze: !!gevraagd, /* de gekozen dag wordt gemarkeerd zodra het adres of de bezoeker hem koos */
    focusDag: null,
    rubrieken: [],
    items: {},
    vensters: [],
    bezig: {},
    klaar: false,
    fout: false,
    fouten: {}, /* per opgehaalde periode: mislukt */
    scrollNaar: null,
    banners: {}, /* per datum: de dagbanner van Nederlanders.fr, of null. Leeg zolang die pagina niets stuurt. */
    wacht: gevraagd, /* de gekozen dag die nog in beeld gebracht moet worden */
    verhalen: {}, /* per maand (JJJJ-MM): {dagen} uit /api/verhalen, 'bezig' of 'mis' */
    proefMaand: {}, /* per maand: besloten proefverhalen van een testversie van nlfr-v2 (gaan voor de API) */
    gesprekken: {}, /* per onderwerp (items van een verhaal): lijst gesprekken van het forum, of 'bezig' */
    /* Mijn omgeving: alleen in het geheugen van deze pagina, geen cookie of opslag */
    omg: { invoer: '', status: null, keuzes: [], keuze: null, straal: 50 },
    centra: null,
  };
  var GEO = 'https://geo.api.gouv.fr/communes';
  var GEO_VELDEN = 'fields=nom,code,codeDepartement,departement,region,centre&format=json';

  function zetItems(lijst) {
    (lijst || []).forEach(function (i) {
      if (!i || typeof i.id !== 'string' || typeof i.titel !== 'string') return;
      var nieuw = [];
      var gezien = {};
      var oud = s.items[i.id] ? s.items[i.id].voorkomens : [];
      (oud.concat(Array.isArray(i.voorkomens) ? i.voorkomens : [])).forEach(function (v) {
        if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v.van || '') || !/^\d{4}-\d{2}-\d{2}$/.test(v.tot || '')) return;
        var sl = v.van + '|' + v.tot;
        if (gezien[sl]) return;
        gezien[sl] = true;
        nieuw.push({ van: v.van, tot: v.tot });
      });
      i.voorkomens = nieuw;
      s.items[i.id] = i;
    });
  }

  function laadVenster(van, tot) {
    var sl = van + '|' + tot;
    s.bezig[sl] = true;
    return haalJson(API + '/api/items?van=' + van + '&tot=' + tot).then(function (j) {
      zetItems(j && j.items);
      s.vensters.push({ van: van, tot: tot });
      delete s.bezig[sl];
    }, function (e) { delete s.bezig[sl]; throw e; });
  }
  function gedekt(van, tot) { return s.vensters.some(function (v) { return v.van <= van && v.tot >= tot; }); }

  function periode() {
    if (s.weergave === 'week') return { soort: 'week', start: weekStart(s.anker), eind: weekEind(s.anker) };
    return { soort: 'maand', start: maandStart(s.anker), eind: maandEind(s.anker) };
  }

  /** Dagverhalen per maand, alleen voor de maand die je bekijkt; een fout maakt de rest nooit onbruikbaar. */
  function zorgVerhalen(dag) {
    var m = dag.slice(0, 7);
    if (s.verhalen[m]) return;
    s.verhalen[m] = 'bezig';
    if (window.parent !== window) { try { window.parent.postMessage({ type: 'kalender-verhalen-vraag', maand: m }, '*'); } catch (e) { /* werkt ook zonder */ } }
    haalJson(API + '/api/verhalen?maand=' + m).then(function (j) {
      if (s.proefMaand[m]) return;
      s.verhalen[m] = j && j.dagen && typeof j.dagen === 'object' ? j.dagen : {};
      teken();
    }, function () { if (!s.proefMaand[m]) s.verhalen[m] = 'mis'; });
  }

  function verhaalVan(dag) {
    var m = s.verhalen[dag.slice(0, 7)];
    return m && typeof m === 'object' && m[dag] ? m[dag] : null;
  }

  /** "Vandaag in Frankrijk": kop en opening altijd zichtbaar, de rest achter Lees verder. */
  function verhaalBlok(dag) {
    var d = verhaalVan(dag);
    if (!d || !d.primair) return null;
    function een(v, hoofd) {
      if (!v || !v.kop) return null;
      var binnen = [];
      var metGesprek = hoofd && dag === s.gekozen && heeftGesprek(v);
      var alineas = alineasVan(v.tekst);
      if (metGesprek) alineas = alineas.slice(0, -1); /* de slotvraag staat in het gespreksblok onder de dag, niet nog eens hier */
      alineas.forEach(function (al) { binnen.push(h('p', { klas: 'kal-verhaal-alinea', tekst: al })); });
      var vervolg = !metGesprek && v.vervolg && veiligeUrl(v.vervolg.url);
      if (vervolg) binnen.push(h('p', {}, [h('a', { klas: 'kal-link', href: nieuwUrl(v, dag), target: '_top', tekst: schoon(v.vervolg.tekst) })]));
      var bronnen = (v.bronnen || []).filter(function (b) { return veiligeUrl(b.url); });
      if (bronnen.length) binnen.push(h('p', { klas: 'kal-detail-bron' }, ['Bron: '].concat(bronnen.map(function (b, i) {
        return h('span', {}, [i ? ', ' : '', externeLink(b.url, schoon(b.houder) + ' ↗', 'kal-link')]);
      }))));
      return h(hoofd ? 'section' : 'div', { klas: 'kal-verhaal' + (hoofd ? '' : ' kal-verhaal-ook'), 'aria-label': hoofd ? 'Vandaag in Frankrijk' : null }, [
        hoofd ? h('p', { klas: 'kal-verhaal-label', tekst: dag === vandaag ? 'Vandaag in Frankrijk' : 'Op deze dag in Frankrijk' }) : null,
        h('h4', { klas: 'kal-verhaal-kop', tekst: schoon(v.kop) }),
        h('p', { klas: 'kal-verhaal-opening', tekst: schoon(v.opening) }),
        binnen.length ? h('details', { klas: 'kal-verhaal-meer' }, [h('summary', { klas: 'kal-verhaal-verder', tekst: 'Lees verder' })].concat(binnen)) : null,
      ]);
    }
    var blok = een(d.primair, true);
    (d.ook || []).forEach(function (v) { var x = een(v, false); if (x && blok) blok.appendChild(x); });
    return blok;
  }

  function zorg() {
    if (!s.klaar) return;
    var p = periode();
    if (gedekt(p.start, p.eind)) return;
    var van = maandStart(p.start);
    var tot = maandEind(p.eind);
    if (s.bezig[van + '|' + tot]) return;
    delete s.fouten[van + '|' + tot];
    laadVenster(van, tot).then(teken, function () { s.fouten[van + '|' + tot] = true; teken(); });
    teken();
  }

  function start() {
    var van = plus(vandaag, -7);
    if (maandStart(vandaag) < van) van = maandStart(vandaag);
    var tot = plus(vandaag, 60);
    teken();
    Promise.all([haalJson(API + '/api/rubrieken'), laadVenster(van, tot)]).then(function (r) {
      s.rubrieken = (Array.isArray(r[0]) ? r[0] : []).filter(function (x) { return x && typeof x.id === 'string'; });
      s.klaar = true;
      s.scrollNaar = gevraagd || vandaag;
      teken();
      zorg();
    }, function () { s.fout = true; teken(); });
  }

  function rubriekInfo(id) { for (var i = 0; i < s.rubrieken.length; i++) if (s.rubrieken[i].id === id) return s.rubrieken[i]; return null; }
  function rubriekNaam(id) { var r = rubriekInfo(id); return r ? schoon(r.naam) : id; }
  function kort(id) { return KORT[id] || rubriekNaam(id); }
  function kleur(id) { var r = rubriekInfo(id); return r && /^#[0-9a-fA-F]{3,8}$/.test(r.kleur || '') ? r.kleur : '#800000'; }
  function rubriekVolgorde(id) { for (var i = 0; i < s.rubrieken.length; i++) if (s.rubrieken[i].id === id) return i; return 99; }

  /** Alles wat in de periode p begint, per dag, zonder filter. */
  function omgevingKeuze() {
    var k = s.omg.keuze;
    return k ? { dep: k.dep, centrum: k.centrum, straal: s.omg.straal } : null;
  }
  /** Filtert entries {item, vk} op de gekozen omgeving en zet het label erbij. */
  function filterOmgeving(entries) {
    var k = omgevingKeuze();
    if (!k) return entries;
    var uit = [];
    entries.forEach(function (e) {
      var o = regioOordeel(e.item, k, s.centra || {});
      if (o.toon) uit.push(o.label ? Object.assign({}, e, { regioLabel: o.label }) : e);
    });
    return uit;
  }

  function omgevingZoek() {
    var vraag = omgevingVraag(s.omg.invoer);
    if (!vraag) { s.omg.status = 'ongeldig'; teken(); return; }
    s.omg.status = 'zoek'; s.omg.keuzes = []; teken();
    var url = GEO + (vraag.soort === 'postcode' ? '?codePostal=' + vraag.waarde : '?nom=' + encodeURIComponent(vraag.waarde) + '&boost=population&limit=6') + '&' + GEO_VELDEN;
    if (!s.centra) haalJson(API + '/api/departementen').then(function (j) { s.centra = j && j.centra || {}; teken(); }, function () { s.centra = {}; });
    haalJson(url).then(function (lijst) {
      var keuzes = (Array.isArray(lijst) ? lijst : []).map(function (g) { return gemeenteKeuze(g, vraag.soort === 'postcode' ? vraag.waarde : null); }).filter(Boolean);
      if (!keuzes.length) { s.omg.status = 'leeg'; teken(); return; }
      if (keuzes.length === 1) { kiesGemeente(keuzes[0]); return; }
      s.omg.keuzes = keuzes; s.omg.status = 'kies'; teken();
    }, function () { s.omg.status = 'fout'; teken(); });
  }
  function kiesGemeente(g) { s.omg.keuze = g; s.omg.keuzes = []; s.omg.status = null; s.omg.straal = 50; teken(); }
  function wisOmgeving() { s.omg = { invoer: '', status: null, keuzes: [], keuze: null, straal: 50 }; teken(); }

  function omgevingBlok() {
    var o = s.omg; var kids = [h('p', { klas: 'kal-omg-kop', tekst: 'Mijn omgeving' })];
    if (o.keuze) {
      var g = o.keuze;
      kids.push(h('p', { klas: 'kal-omg-plaats', tekst: g.naam + (g.postcode ? ' (' + g.postcode + ')' : '') + ', ' + (g.depNaam || 'departement') + ' (' + g.dep + ')' + (g.regio ? ', ' + g.regio : '') }));
      kids.push(h('div', { klas: 'kal-chips', role: 'group', 'aria-label': 'Afstand voor uitjes' }, STRALEN.map(function (km) {
        return kn('kal-chip', 'circa ' + km + ' km', { 'aria-pressed': o.straal === km ? 'true' : 'false', 'data-focus': 'straal:' + km, onclick: function () { s.omg.straal = km; teken(); } });
      }).concat([kn('kal-chip', 'Heel Frankrijk', { 'data-focus': 'heel-frankrijk', onclick: wisOmgeving })])));
      kids.push(h('p', { klas: 'kal-omg-uitleg', tekst: 'Afstand hemelsbreed vanaf het centrum van ' + g.naam + ', geen rijafstand. Alleen uitjes met een bekende plek worden gefilterd; belastingen, uitkeringen, feestdagen en andere verplichtingen blijven altijd staan. Een postcode zegt niets over je fiscale woonplaats.' }));
      return h('div', { klas: 'kal-omg' }, kids);
    }
    var veld = h('input', { klas: 'kal-omg-veld', type: 'text', inputmode: 'text', autocomplete: 'off', 'aria-label': 'Franse postcode of plaatsnaam', placeholder: 'Postcode of plaats, bijvoorbeeld 24200', value: o.invoer, 'data-focus': 'omg-veld',
      oninput: function (ev) { s.omg.invoer = ev.target.value; },
      onkeydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); omgevingZoek(); } } });
    kids.push(h('div', { klas: 'kal-omg-rij' }, [veld, kn('kal-opnieuw', o.status === 'zoek' ? 'Zoeken...' : 'Zoek', { 'data-focus': 'omg-zoek', onclick: omgevingZoek })]));
    var melding = { ongeldig: 'Typ een Franse postcode van vijf cijfers of een plaatsnaam.', leeg: 'Deze plaats of postcode vonden we niet in Frankrijk. Controleer de spelling of probeer de postcode.', fout: 'De gemeentegegevens zijn nu niet bereikbaar. De kalender werkt gewoon; probeer het later opnieuw.' }[o.status];
    if (melding) kids.push(h('p', { klas: 'kal-omg-melding', role: 'status', tekst: melding }));
    if (o.status === 'kies') {
      kids.push(h('p', { klas: 'kal-omg-uitleg', tekst: 'Bij deze invoer horen meer gemeenten. Kies de jouwe:' }));
      kids.push(h('div', { klas: 'kal-chips', role: 'group', 'aria-label': 'Kies je gemeente' }, o.keuzes.map(function (g) {
        return kn('kal-chip', g.naam + ' (' + g.dep + ')', { 'data-focus': 'gemeente:' + g.insee, onclick: function () { kiesGemeente(g); } });
      })));
    } else if (!melding) kids.push(h('p', { klas: 'kal-omg-uitleg', tekst: 'Niet verplicht. Zonder keuze zie je heel Frankrijk. Je keuze blijft alleen op deze pagina en wordt nergens bewaard.' }));
    return h('div', { klas: 'kal-omg' }, kids);
  }

  function verzamelPerDag(p) {
    var perDag = {};
    Object.keys(s.items).forEach(function (id) {
      var item = s.items[id];
      item.voorkomens.forEach(function (vk) {
        if (vk.van >= p.start && vk.van <= p.eind) (perDag[vk.van] = perDag[vk.van] || []).push({ item: item, vk: vk });
        else if (vk.van < p.start && vk.tot >= p.start) (perDag[p.start] = perDag[p.start] || []).push({ item: item, vk: vk, loopt: true });
      });
    });
    Object.keys(perDag).forEach(function (d) { perDag[d] = filterOmgeving(perDag[d]).sort(vergelijk); });
    return perDag;
  }
  /* ---------- opbouw van het scherm ---------- */

  function kn(klas, tekst, props, kids) {
    var p = { type: 'button', klas: 'kal-b ' + klas };
    if (tekst != null) p.tekst = tekst;
    for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) p[k] = props[k];
    return h('button', p, kids);
  }

  function schakelaar() {
    function stuk(w, tekst) {
      return kn('kal-schakel-knop kal-schakel-' + w, tekst, {
        'aria-pressed': s.weergave === w || (w === 'maand' && s.weergave === 'lijst' && stand.smal) ? 'true' : 'false',
        'data-focus': 'weergave:' + w,
        onclick: function () { if (s.gekozen) s.anker = s.gekozen; s.weergave = w; s.open = null; teken(); zorg(); },
      });
    }
    return h('div', { klas: 'kal-schakel', role: 'group', 'aria-label': 'Weergave' }, [stuk('maand', 'Maand'), stuk('week', 'Week'), stuk('lijst', 'Lijst')]);
  }

  function titelTekst(p) {
    if (p.soort === 'maand') { var x = lees(p.start); return MAANDEN[x.m - 1] + ' ' + x.j; }
    var a = lees(p.start); var b = lees(p.eind);
    if (a.j !== b.j) return dagMaand(p.start, true) + ' tot ' + dagMaand(p.eind, true);
    if (a.m !== b.m) return dagMaand(p.start) + ' tot ' + dagMaand(p.eind);
    return a.d + ' tot ' + b.d + ' ' + MAANDEN[b.m - 1];
  }

  function navigatie(p) {
    var eenheid = p.soort === 'maand' ? 'maand' : 'week';
    return h('div', { klas: 'kal-nav' }, [
      kn('kal-pijl', '‹', { 'aria-label': 'Vorige ' + eenheid, 'data-focus': 'vorige', onclick: function () { verschuif(-1); } }),
      h('h2', { klas: 'kal-titel', 'aria-live': 'polite', tekst: titelTekst(p) }),
      kn('kal-vandaag', 'Vandaag', { 'data-focus': 'vandaag', onclick: function () { s.scrollNaar = vandaag; kies(vandaag); } }),
      kn('kal-pijl', '›', { 'aria-label': 'Volgende ' + eenheid, 'data-focus': 'volgende', onclick: function () { verschuif(1); } }),
    ]);
  }

  function verschuif(n) {
    var p = periode();
    var nieuw = p.soort === 'maand' ? verschuifMaand(p.start, n) : plus(p.start, 7 * n);
    /* bladeren kiest vandaag als die in de periode valt, anders de eerste dag; zonder naar het dagblok te scrollen */
    var eerste = p.soort === 'maand' ? nieuw : weekStart(nieuw);
    var laatste = p.soort === 'maand' ? maandEind(nieuw) : weekEind(nieuw);
    zetKeuze(vandaag >= eerste && vandaag <= laatste ? vandaag : eerste);
    s.wacht = null;
    teken(); zorg(); meldGekozen(s.gekozen);
  }
  /* Eén datum voor alles: markering, weergave, de pagina eromheen en het adres van dit document. */
  function zetKeuze(iso) {
    s.anker = iso; s.gekozen = iso; s.open = null; s.toonKeuze = true;
    zetAdres(iso);
  }
  function zetAdres(iso) {
    try {
      var u = new URL(window.location.href);
      u.searchParams.set('dag', iso);
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    } catch (e) { /* werkt ook zonder */ }
  }
  function kies(iso) { s.wacht = iso; zetKeuze(iso); teken(); zorg(); meldGekozen(iso); }

  /*
   * Proefmaand "van kalender naar forum" (akkoord eigenaar 1-1-2027, issue 19). Onder de gekozen dag: de slotvraag van het dagverhaal
   * en één actie van 48 px naar het forum, in hetzelfde venster (buiten dit kader). Leden beginnen zelf een gesprek; zodra er een
   * goedgekeurd bericht over hetzelfde onderwerp is, wordt "Praat mee" de hoofdactie. Het onderwerp is het dagverhaal zelf; alleen een
   * uitdrukkelijk gedeelde editie (zoals Volnay 2027) deelt een gesprek over meer dagen. Dat beslist de pagina eromheen, niet dit kader.
   * Vier toestanden: bezig, leeg (knop om te beginnen), gesprek (Praat mee) en fout ("Opnieuw proberen", geen startknop: zo ontstaan
   * geen dubbele gesprekken als het forum even niet antwoordt). Alleen in Nederlanders.fr wordt naar gesprekken gevraagd; elders
   * (InfoPoche, Infofrankrijk, los) is er geen forum om te vragen en staat gewoon de knop.
   */
  var ouderHerkomst = null;
  var ouderRegio = null; /* regio van de pagina eromheen (bezoeker kwam van een regiopagina), gaat mee naar het formulier */
  var WACHT_MS = 6000;
  function alineasVan(t) { return String(t || '').split(/\n\s*\n/).map(function (a) { return a.replace(/\s+/g, ' ').trim(); }).filter(Boolean); }
  function heeftGesprek(v) { return !!(v && v.vervolg && veiligeUrl(v.vervolg.url) && alineasVan(v.tekst).length > 1); }
  function nlfrOuder() {
    if (window.parent === window) return null;
    if (ouderHerkomst) return ouderHerkomst;
    var o = null;
    try { if (location.ancestorOrigins && location.ancestorOrigins.length) o = location.ancestorOrigins[0]; } catch (e) { /* niet overal */ }
    if (!o) { try { o = new URL(document.referrer).origin; } catch (e) { o = null; } }
    return o && bannerHerkomst(o) ? o : null;
  }
  function forumUrl(u) {
    var url = new URL(u);
    var ouder = nlfrOuder();
    /* in een testversie van nlfr-v2 blijft de bezoeker in die testversie */
    if (url.origin === 'https://www.nederlanders.fr' && ouder && PROEF_HERKOMST.test(ouder)) url = new URL(url.pathname + url.search, ouder);
    return url;
  }
  function geldigId(x) { return typeof x === 'string' && /^[a-z0-9][a-z0-9-]{2,99}$/.test(x); }
  function nieuwUrl(v, dag) {
    try {
      var url = forumUrl(v.vervolg.url);
      if (url.pathname === '/nieuw') {
        url.searchParams.delete('item');
        url.searchParams.set('dag', dag);
        if (geldigId(v.id)) url.searchParams.set('verhaal', v.id);
        if (ouderRegio && !url.searchParams.get('regio')) url.searchParams.set('regio', ouderRegio);
      }
      return url.href;
    } catch (e) { return v.vervolg.url; }
  }
  function gesprekSleutel(v, dag) { return dag + '|' + (v.id || ''); }
  function vraagGesprekken(v, dag, opnieuw) {
    var k = gesprekSleutel(v, dag);
    var ouder = nlfrOuder();
    if (!ouder || !geldigId(v.id)) return;
    var nu = s.gesprekken[k];
    if (nu && !opnieuw) return;
    s.gesprekken[k] = { stand: 'bezig' };
    try { window.parent.postMessage({ type: 'kalender-gesprekken-vraag', sleutel: k, dag: dag, verhaal: v.id }, ouder); } catch (e) { s.gesprekken[k] = { stand: 'fout' }; return; }
    setTimeout(function () {
      var st = s.gesprekken[k];
      if (st && st.stand === 'bezig') { s.gesprekken[k] = { stand: 'fout' }; if (s.klaar) teken(); }
    }, WACHT_MS);
  }
  function gesprekBlok(dag) {
    var d = verhaalVan(dag);
    var v = d && d.primair;
    if (!heeftGesprek(v)) return null;
    vraagGesprekken(v, dag, false);
    var alineas = alineasVan(v.tekst);
    var st = nlfrOuder() && geldigId(v.id) ? (s.gesprekken[gesprekSleutel(v, dag)] || { stand: 'bezig' }) : { stand: 'leeg' };
    var lijst = st.stand === 'klaar' ? st.lijst : [];
    var kids = [];
    if (lijst.length) kids.push(h('p', { klas: 'kal-gesprek-label', tekst: 'Praat mee op het forum' }));
    kids.push(h('p', { klas: 'kal-gesprek-vraag', tekst: alineas[alineas.length - 1] }));
    if (st.stand === 'bezig') {
      kids.push(h('p', { klas: 'kal-gesprek-meta', role: 'status', tekst: 'Gesprekken op het forum worden opgehaald…' }));
    } else if (st.stand === 'fout') {
      kids.push(h('p', { klas: 'kal-gesprek-meta', role: 'status', tekst: 'We kunnen de gesprekken nu niet ophalen.' }));
      var knop = h('button', { klas: 'kal-gesprek-knop', type: 'button', tekst: 'Opnieuw proberen' });
      knop.addEventListener('click', function () { vraagGesprekken(v, dag, true); teken(); });
      kids.push(knop);
    } else if (lijst.length) {
      var g = lijst[0];
      kids.push(h('a', { klas: 'kal-gesprek-knop', href: g.url, target: '_top', tekst: 'Praat mee: ' + g.titel }));
      kids.push(h('p', { klas: 'kal-gesprek-meta', tekst: g.reacties === 1 ? '1 reactie' : g.reacties + ' reacties' }));
      lijst.slice(1).forEach(function (x) { kids.push(h('p', {}, [h('a', { klas: 'kal-link', href: x.url, target: '_top', tekst: x.titel })])); });
      kids.push(h('p', {}, [h('a', { klas: 'kal-link kal-gesprek-ander', href: nieuwUrl(v, dag), target: '_top', tekst: 'Begin een ander gesprek' })]));
    } else {
      kids.push(h('a', { klas: 'kal-gesprek-knop', href: nieuwUrl(v, dag), target: '_top', tekst: schoon(v.vervolg.tekst) }));
    }
    return h('section', { klas: 'kal-gesprek', 'aria-label': 'Naar het forum' }, kids);
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (window.parent === window || ev.source !== window.parent || !bannerHerkomst(ev.origin) || !d) return;
    ouderHerkomst = ev.origin;
    if (d.type === 'nlfr-context') {
      ouderRegio = typeof d.regio === 'string' && /^[a-z0-9-]{2,60}$/.test(d.regio) ? d.regio : null;
      if (s.klaar) teken();
    }
    if (d.type === 'nlfr-gesprekken' && typeof d.sleutel === 'string' && s.gesprekken[d.sleutel]) {
      if (d.mis || !Array.isArray(d.gesprekken)) { s.gesprekken[d.sleutel] = { stand: 'fout' }; if (s.klaar) teken(); return; }
      var lijst = d.gesprekken.filter(function (g) {
        return g && typeof g.titel === 'string' && typeof g.url === 'string' && /^\/bericht\/[A-Za-z0-9-]{1,120}$/.test(g.url);
      }).slice(0, 3).map(function (g) {
        return { titel: schoon(g.titel).slice(0, 140), url: ev.origin + g.url, reacties: typeof g.reacties === 'number' && g.reacties >= 0 ? Math.floor(g.reacties) : 0 };
      });
      s.gesprekken[d.sleutel] = { stand: 'klaar', lijst: lijst };
      if (s.klaar) teken();
    }
    /* besloten proefverhalen: alleen van een testversie van nlfr-v2 (achter de inlog van Vercel), nooit van de echte site */
    if (d.type === 'nlfr-verhalen' && PROEF_HERKOMST.test(ev.origin) && typeof d.maand === 'string' && /^\d{4}-\d{2}$/.test(d.maand) && d.dagen && typeof d.dagen === 'object') {
      s.proefMaand[d.maand] = true;
      s.verhalen[d.maand] = d.dagen;
      if (s.klaar) teken();
    }
  });

  /*
   * Dagbanner van Nederlanders.fr. Alleen de pagina eromheen, op een van deze adressen, mag hem sturen; het plaatje moet daar
   * ook vandaan komen. Alle tekst gaat als tekst in de pagina. Zonder bericht verandert er niets (InfoPoche, Infofrankrijk).
   */
  var BANNER_HERKOMST = ['https://www.nederlanders.fr', 'https://nlfr-v2.vercel.app'];
  /* Testversies van nlfr-v2 (alleen voor het eigen Vercel-team, achter de inlog van Vercel) mogen de dagbanner ook sturen. */
  var PROEF_HERKOMST = /^https:\/\/nlfr-v2-[a-z0-9-]+-anton-noes-projects\.vercel\.app$/;
  function bannerHerkomst(o) { return BANNER_HERKOMST.indexOf(o) >= 0 || PROEF_HERKOMST.test(o); }
  function bannerUrl(u) {
    if (typeof u !== 'string') return null;
    try { var url = new URL(u); return bannerHerkomst(url.origin) ? url.href : null; } catch (e) { return null; }
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (window.parent === window || ev.source !== window.parent || !bannerHerkomst(ev.origin)) return;
    if (!d || d.type !== 'nlfr-dagbanner' || !/^\d{4}-\d{2}-\d{2}$/.test(d.dag || '')) return;
    var src = d.geen ? null : bannerUrl(d.src);
    /* doel: de dag van de aangekondigde gebeurtenis (label Morgen of Nog een week), alleen een echte dag kort erna */
    var doel = typeof d.doel === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.doel) && d.doel > d.dag && d.doel <= plus(d.dag, 31) ? d.doel : null;
    var nieuw = src ? { src: src, alt: schoon(d.alt), regel: schoon(d.regel), naam: schoon(d.naam), noot: schoon(d.noot), doel: doel } : null;
    if (Object.prototype.hasOwnProperty.call(s.banners, d.dag) && JSON.stringify(s.banners[d.dag]) === JSON.stringify(nieuw)) return;
    s.banners[d.dag] = nieuw;
    if (d.dag === s.gekozen && s.klaar) teken();
  });

  function dagBanner(iso) {
    var b = iso === s.gekozen ? s.banners[iso] : null;
    if (!b) return null;
    return h('figure', { klas: 'kal-dagbanner' }, [
      h('img', { src: b.src, alt: b.alt, width: 904, height: 200 }),
      h('figcaption', {}, [
        b.regel ? h('span', { klas: 'kal-dagbanner-regel', tekst: b.regel }) : null,
        b.naam ? h('span', { klas: 'kal-dagbanner-naam', tekst: b.naam + ' \u00b7 illustratie Communities Abroad' }) : null,
        b.noot ? h('span', { klas: 'kal-dagbanner-naam', tekst: b.noot }) : null,
        b.doel ? kn('kal-opnieuw kal-dagbanner-sprong', 'Naar ' + dagNaam(b.doel) + ' ' + dagMaand(b.doel, b.doel.slice(0, 4) !== iso.slice(0, 4)) + ' ›', {
          'data-focus': 'sprong:' + b.doel, onclick: function () { s.scrollNaar = b.doel; s.toonKeuze = true; kies(b.doel); },
        }) : null,
      ]),
    ]);
  }

  /* Aan de pagina eromheen (alleen als die er is): deze dag is gekozen. Niets anders dan de datum. */
  function meldGekozen(iso) {
    if (window.parent === window) return;
    try { window.parent.postMessage({ type: 'kalender-gekozen', datum: iso }, '*'); } catch (e) { /* werkt ook zonder */ }
  }

  /* Pijltjes op een datum: naar een andere dag, de focus gaat mee. Enter en spatie doet de knop zelf. */
  function toetsDag(ev, iso) {
    var stap = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!stap) return;
    ev.preventDefault();
    s.focusDag = plus(iso, stap);
    kies(s.focusDag);
  }

  function filterRij(perDag) {
    var heeft = rubriekenMetItems(perDag);
    var ids = s.rubrieken.map(function (r) { return r.id; });
    s.aan.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    function chip(id, tekst) {
      var actief = id === '' ? !s.aan.length : s.aan.indexOf(id) >= 0;
      var leeg = id !== '' && !heeft[id] && !actief;
      var props = { 'aria-pressed': actief ? 'true' : 'false', 'data-focus': 'rubriek:' + id };
      if (leeg) { props['aria-disabled'] = 'true'; props.title = 'Geen items in deze periode'; }
      else props.onclick = function () { s.aan = schakelRubriek(s.aan, id); s.open = null; teken(); };
      return kn('kal-chip' + (leeg ? ' kal-chip-leeg' : ''), tekst, props);
    }
    return h('div', { klas: 'kal-chips', role: 'group', 'aria-label': 'Rubriek' },
      [chip('', 'Alles')].concat(ids.map(function (id) { return chip(id, kort(id)); })));
  }

  function aanNamen() { return s.aan.map(function (id) { return rubriekNaam(id).toLowerCase(); }).join(', '); }

  function puntjeVoor(e) {
    var p = h('span', { klas: 'kal-punt', 'aria-hidden': 'true' });
    p.style.setProperty('--kal-punt', kleur(e.item.rubriek));
    return p;
  }

  /** Minikaart van een item binnen een dagcel van het rooster (>700px). */
  function itemMini(e, dag) {
    var sleutel = e.item.id + '|' + e.vk.van;
    return h('button', {
      type: 'button', klas: 'kal-mini' + (s.open === sleutel ? ' kal-mini-open' : ''),
      'aria-pressed': s.open === sleutel ? 'true' : 'false',
      title: schoon(e.item.titel), 'data-focus': 'mini:' + sleutel + ':' + dag,
      onclick: function (ev) {
        ev.stopPropagation();
        if (s.gekozen !== dag) s.wacht = dag;
        s.gekozen = dag; s.toonKeuze = true; zetAdres(dag);
        s.open = s.open === sleutel && s.openDag === dag ? null : sleutel; s.openDag = dag;
        teken(); meldGekozen(dag);
      },
    }, [puntjeVoor(e), h('span', { klas: 'kal-mini-titel', tekst: schoon(e.item.titel) })]);
  }

  function dagCel(dag, entries, isWeek, tabDag) {
    var iso = dag.datum;
    var gekozen = iso === s.gekozen;
    var x = lees(iso);
    var getoond = entries.slice(0, isWeek ? MAX_IN_CEL_WEEK : MAX_IN_CEL_MAAND);
    var meer = entries.length - getoond.length;
    /* de datum is een eigen knop; de afspraken eronder zijn losse knoppen */
    var kop = h('button', {
      type: 'button', klas: 'kal-celkop', 'data-datum': iso, 'data-focus': 'datum:' + iso,
      'aria-pressed': gekozen ? 'true' : 'false', 'aria-label': dagLabel(iso),
      tabindex: iso === tabDag ? '0' : '-1',
      onkeydown: function (ev) { toetsDag(ev, iso); },
    }, [
      isWeek ? h('span', { klas: 'kal-celdagnaam', tekst: DAG_KORT[(new Date(Date.UTC(x.j, x.m - 1, x.d)).getUTCDay() + 6) % 7] }) : null,
      h('span', { klas: 'kal-celnr', tekst: String(x.d) }),
    ]);
    var inhoud = h('span', { klas: 'kal-celitems' }, getoond.map(function (e) { return itemMini(e, iso); }).concat(meer > 0 ? [h('span', { klas: 'kal-meer', tekst: '+' + meer + ' meer' })] : []));
    return h('div', {
      klas: 'kal-cel' + (dag.inMaand ? '' : ' kal-buiten') + (iso === vandaag ? ' kal-nu' : '') + (gekozen ? ' kal-gekozen' : ''),
      onclick: function () { kies(iso); },
    }, [kop, inhoud]);
  }

  function rooster(p, perDag) {
    var dagen = p.soort === 'maand' ? maandDagen(s.anker) : weekDagen(s.anker);
    var koppen = DAG_KORT.map(function (d) { return h('div', { klas: 'kal-dagkop', 'aria-hidden': 'true', tekst: d }); });
    var na = paneelNaIndex(dagen, s.gekozen);
    var kids = koppen.slice();
    /* precies één datum is met Tab bereikbaar */
    var tabDag = dagen.some(function (d) { return d.datum === s.gekozen; }) ? s.gekozen : p.start;
    dagen.forEach(function (dag, i) {
      kids.push(dagCel(dag, filterPerRubriek(perDag[dag.datum] || [], s.aan), p.soort === 'week', tabDag));
      if (i === na) kids.push(daglijst()); /* breed: het detailpaneel direct onder de weekrij van de gekozen dag */
    });
    return h('div', { klas: 'kal-rooster' + (p.soort === 'week' ? ' kal-rooster-week' : ''), role: 'group', 'aria-label': titelTekst(p) }, kids);
  }

  function metaRegel(e) {
    var delen = [rubriekNaam(e.item.rubriek)];
    if (e.item.tijd) delen.push(e.item.tijd);
    if (e.regioLabel) delen.push(e.regioLabel);
    else if (!isHeelFrankrijk(e.item.gebied)) delen.push(gebiedTekst(e.item.gebied));
    return delen.join(' · ');
  }

  function detailPaneel() {
    if (!s.open) return null;
    var gevonden = null;
    Object.keys(s.items).forEach(function (id) {
      s.items[id].voorkomens.forEach(function (vk) {
        if (id + '|' + vk.van === s.open) gevonden = { item: s.items[id], vk: vk };
      });
    });
    if (!gevonden) return null;
    var item = gevonden.item;
    var delen = [
      h('div', { klas: 'kal-detail-kop' }, [
        h('h3', { klas: 'kal-detail-titel', tekst: schoon(item.titel) }),
        kn('kal-detail-sluit', '✕ Sluiten', { 'aria-label': 'Detail sluiten', onclick: function () { s.open = null; teken(); } }),
      ]),
      h('p', { klas: 'kal-detail-meta', tekst: metaRegel(gevonden) }),
    ];
    var tekst = schoon(item.tekst_u || item.tekst || '');
    if (tekst) delen.push(h('p', { klas: 'kal-detail-tekst', tekst: tekst }));
    var bron = item.bron || {};
    var bronUrl = veiligeUrl(bron.url);
    if (bron.gecontroleerd && /^\d{4}-\d{2}-\d{2}$/.test(bron.gecontroleerd)) {
      var regel = [h('span', { tekst: 'Gecontroleerd op ' + datumNl(bron.gecontroleerd) })];
      if (bronUrl) { regel.push(' · '); regel.push(externeLink(bronUrl, 'Bekijk de bron ↗', 'kal-link')); }
      delen.push(h('p', { klas: 'kal-detail-bron' }, regel));
    } else if (bronUrl) {
      delen.push(h('p', { klas: 'kal-detail-bron' }, [externeLink(bronUrl, 'Bekijk de bron ↗', 'kal-link')]));
    }
    var link = veiligeUrl(item.link);
    if (link) delen.push(h('p', {}, [externeLink(link, leesMeerTekst(link), 'kal-actie')]));
    if (item.soort !== 'banner' && item.soort !== 'mijlpaal') {
      var voorlopig = item.status === 'te_verifieren' || item.datum_zeker === false;
      var ics = API + '/api/afspraak?id=' + encodeURIComponent(item.id) + '&datum=' + gevonden.vk.van;
      var knop = h('a', { klas: 'kal-actie kal-ics', href: ics, download: '', tekst: voorlopig ? 'Zet in mijn agenda (voorlopige datum)' : 'Zet in mijn agenda' });
      delen.push(h('p', {}, [knop]));
      delen.push(h('p', { klas: 'kal-ics-uitleg', tekst: 'Voegt deze ene afspraak eenmalig toe aan je agenda-app. Verandert de datum later, dan past je agenda zich niet vanzelf aan; met een abonnement (onderaan de kalender) wel.' }));
    }
    return h('div', { klas: 'kal-detail', role: 'region', 'aria-label': 'Detail' }, delen);
  }

  function itemRij(e, dag, plek) {
    var sleutel = e.item.id + '|' + e.vk.van;
    var open = s.open === sleutel && s.openDag === dag;
    var meta = e.loopt ? 'tot en met ' + dagMaand(e.vk.tot, e.vk.tot.slice(0, 4) !== dag.slice(0, 4)) + ' · ' + metaRegel(e) : metaRegel(e);
    return kn('kal-rij', null, {
      'aria-pressed': open ? 'true' : 'false', 'data-focus': plek + ':' + sleutel + ':' + dag,
      onclick: function () {
        s.open = open ? null : sleutel; s.openDag = dag;
        s.gekozen = dag; s.anker = dag; s.toonKeuze = true; zetAdres(dag);
        teken(); meldGekozen(dag);
      },
    }, [puntjeVoor(e), h('span', { klas: 'kal-rijtekst' }, [
      h('span', { klas: 'kal-rijtitel', tekst: schoon(e.item.titel) }),
      h('span', { klas: 'kal-rijmeta', tekst: meta }),
    ])]);
  }

  function inhoudVan(dag) {
    var alles = dagInhoud(Object.keys(s.items).map(function (id) { return s.items[id]; }), dag);
    return { vandaag: filterOmgeving(filterPerRubriek(alles.vandaag, s.aan)), looptOok: filterOmgeving(filterPerRubriek(alles.looptOok, s.aan)) };
  }

  /** De items van één dagblok: eerst wat die dag begint, dan ingeklapt wat al liep (open als er verder niets is). */
  function vulDagblok(gebied, dag, inhoud, plek) {
    function zet(doel, e) {
      doel.appendChild(itemRij(e, dag, plek));
      if (s.open === e.item.id + '|' + e.vk.van && s.openDag === dag) {
        var det = detailPaneel();
        if (det) { det.className += ' kal-detail-inline'; doel.appendChild(det); }
      }
    }
    var vandaagLijst = inhoud.vandaag; var looptOok = inhoud.looptOok;
    if (!vandaagLijst.length && !looptOok.length) {
      if (s.aan.length) {
        gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: 'Niets in ' + aanNamen() + ' op deze dag.' }));
        gebied.appendChild(kn('kal-opnieuw', 'Toon alle rubrieken', { 'data-focus': plek + ':alles:' + dag, onclick: function () { s.aan = []; teken(); } }));
      } else if (maandMislukt(dag)) {
        gebied.appendChild(melding('Deze dag kon niet worden geladen.'));
      } else {
        gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: 'Niets op deze dag.' }));
      }
      return;
    }
    if (vandaagLijst.length && looptOok.length) gebied.appendChild(h('h4', { klas: 'kal-groep', tekst: dag === vandaag ? 'Vandaag' : 'Op deze dag' }));
    vandaagLijst.forEach(function (e) { zet(gebied, e); });
    if (!looptOok.length) return;
    var geopend = s.openDag === dag && looptOok.some(function (e) { return s.open === e.item.id + '|' + e.vk.van; });
    var open = geopend || (Object.prototype.hasOwnProperty.call(s.loopt, dag) ? s.loopt[dag] : !vandaagLijst.length);
    var blok = h('details', { klas: 'kal-loopt', open: open });
    blok.appendChild(h('summary', {
      klas: 'kal-loopt-kop', tekst: 'Loopt ook (' + looptOok.length + ')', 'data-focus': plek + ':loopt:' + dag,
      onclick: function () { s.loopt[dag] = !blok.open; },
    }));
    looptOok.forEach(function (e) { zet(blok, e); });
    gebied.appendChild(blok);
  }

  /** Het paneel van de gekozen dag (breed): de volledige lijst van die dag, een geopend item toont zijn details direct onder zichzelf. */
  function daglijst() {
    var gebied = h('div', { klas: 'kal-daglijst', role: 'region', 'aria-label': dagLabel(s.gekozen) });
    var banner = dagBanner(s.gekozen);
    if (banner) gebied.appendChild(banner);
    gebied.appendChild(h('h3', { klas: 'kal-dagtitel', tekst: dagLabel(s.gekozen) }));
    zorgVerhalen(s.gekozen);
    var verhaal = verhaalBlok(s.gekozen);
    if (verhaal) gebied.appendChild(verhaal);
    vulDagblok(gebied, s.gekozen, inhoudVan(s.gekozen), 'dag');
    var gesprek = gesprekBlok(s.gekozen);
    if (gesprek) gebied.appendChild(gesprek);
    return gebied;
  }

  /** Lijst per dag (telefoon, en de weergave Lijst): de dagen waarop iets begint, de eerste dag als er al iets loopt, en de gekozen dag. */
  function lijstTerugval(p) {
    var toch = s.gekozen && s.gekozen >= p.start && s.gekozen <= p.eind && (s.toonKeuze || s.banners[s.gekozen]) ? s.gekozen : null; /* deze dag staat er ook als er niets op valt */
    var gebied = h('div', { klas: 'kal-lijst' });
    for (var d = p.start; d <= p.eind; d = plus(d, 1)) {
      var inhoud = inhoudVan(d);
      if (!inhoud.vandaag.length && d !== toch && !(d === p.start && inhoud.looptOok.length) && !(verhaalVan(d) && verhaalVan(d).primair)) continue;
      var banner = dagBanner(d);
      if (banner) gebied.appendChild(banner);
      gebied.appendChild(dagKop(d));
      zorgVerhalen(d);
      var vb = verhaalBlok(d);
      if (vb) gebied.appendChild(vb);
      vulDagblok(gebied, d, inhoud, 'lijst');
      var gb = d === s.gekozen ? gesprekBlok(d) : null;
      if (gb) gebied.appendChild(gb);
    }
    if (!gebied.firstChild) gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: s.aan.length ? 'Niets in ' + aanNamen() + (p.soort === 'maand' ? ' in deze maand.' : ' op deze dagen.') : (p.soort === 'maand' ? 'Niets in deze maand.' : 'Niets op deze dagen.') }));
    return gebied;
  }

  function dagKop(d) {
    var kop = h('h3', { klas: 'kal-dagtitel', tekst: dagLabel(d), 'data-dag': d, onclick: function () {
      if (s.gekozen !== d) kies(d); else meldGekozen(d);
    } });
    if (d === vandaag) kop.className += ' kal-dagtitel-nu';
    if (d === s.gekozen && s.toonKeuze) kop.className += ' kal-dagtitel-gekozen';
    return kop;
  }

  function melding(tekst) {
    return h('div', { klas: 'kal-melding', role: 'alert' }, [
      h('p', { tekst: tekst }),
      kn('kal-opnieuw', 'Opnieuw proberen', { onclick: function () { if (s.klaar) zorg(); else start(); } }),
    ]);
  }

  /** Is het venster waarin deze dag valt niet geladen (fout) en ook door geen ander venster gedekt? */
  function maandMislukt(dag) {
    if (gedekt(dag, dag)) return false;
    return Object.keys(s.fouten).some(function (k) { var d = k.split('|'); return s.fouten[k] && d[0] <= dag && d[1] >= dag; });
  }

  function agendaRegel() {
    var regels = [h('li', {}, [externeLink(API + '/ical/alles.ics', 'Hele kalender', 'kal-link')])];
    s.rubrieken.forEach(function (r) {
      regels.push(h('li', {}, [externeLink(API + '/ical/' + encodeURIComponent(r.id) + '.ics', schoon(r.naam), 'kal-link')]));
    });
    return h('div', { klas: 'kal-abo' }, [
      h('p', { klas: 'kal-abo-kop', tekst: 'Zet een rubriek in je eigen agenda' }),
      h('p', { klas: 'kal-abo-uitleg', tekst: 'Abonneren: klik op een rubriek en je agenda-app vraagt of je de kalender wilt toevoegen. Een agenda-app die abonnementen ondersteunt, haalt wijzigingen daarna zelf op. Wil je één afspraak toevoegen, open die dan en kies Zet in mijn agenda.' }),
      h('ul', { klas: 'kal-abo-lijst' }, regels),
      abonnementAdres(),
    ]);
  }

  /** Het abonnementsadres om te kopiëren, voor agenda-apps die een adres vragen (Google Agenda: Via URL). */
  function abonnementAdres() {
    var adres = (API || (window.location.protocol + '//' + window.location.host)) + '/ical/alles.ics';
    var veld = h('input', { klas: 'kal-abo-adres', type: 'text', readonly: 'readonly', value: adres, 'aria-label': 'Abonnementsadres van de hele kalender', onfocus: function () { veld.select(); } });
    var status = h('span', { klas: 'kal-abo-status', role: 'status' });
    var knop = kn('kal-opnieuw', 'Kopieer adres', { onclick: function () {
      function mis() { veld.focus(); veld.select(); status.textContent = 'Kopiëren lukte niet: het adres is geselecteerd, kopieer het zelf.'; }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(adres).then(function () { status.textContent = 'Adres gekopieerd.'; }, mis);
        else mis();
      } catch (e) { mis(); }
    } });
    return h('div', { klas: 'kal-abo-kopie' }, [h('p', { klas: 'kal-abo-uitleg', tekst: 'Of kopieer het adres van de hele kalender:' }), veld, knop, status]);
  }

  var root = document.getElementById('kalender');

  /*
   * Weergave en schaal: klassen op het hoofdelement, gezet door dit script (geen media query op de breedte),
   * want in een iframe op een brede pagina zonder viewport-instelling is het venster 925 px terwijl de telefoon 390 px is.
   * Schaal via de CSS-variabele --kal-s, waar elke maat in kalender.css mee vermenigvuldigd wordt: geef dezelfde uitkomst in elke browser en de gemeten lettergrootte klopt, waar CSS zoom pas recent overal werkt.
   */
  var stand = { smal: false, schaal: 1 };
  function pasWeergaveToe() {
    var iw = window.innerWidth || document.documentElement.clientWidth || 0;
    var sw = window.screen && window.screen.width ? window.screen.width : 0;
    var nieuw = bepaalWeergave(iw, sw);
    var veranderd = nieuw.smal !== stand.smal || Math.abs(nieuw.schaal - stand.schaal) > 0.005 || !root.hasAttribute('data-stand');
    stand = nieuw;
    root.classList.toggle('kal-breed', !nieuw.smal);
    root.classList.toggle('kal-eng', iw / nieuw.schaal < 421);
    document.documentElement.style.setProperty('--kal-s', String(Math.round(nieuw.schaal * 1000) / 1000));
    root.setAttribute('data-stand', nieuw.smal ? 'smal' : 'breed');
    return veranderd;
  }
  pasWeergaveToe();
  function bijDraaienOfResize() { if (pasWeergaveToe() && s.klaar) teken(); else stuurHoogte(); }
  window.addEventListener('resize', bijDraaienOfResize);
  window.addEventListener('orientationchange', function () { setTimeout(bijDraaienOfResize, 150); });

  function teken() {
    var delen = [];
    if (s.fout && !s.klaar) {
      delen.push(melding('De kalender is nu niet bereikbaar.'));
    } else {
      var p = periode();
      var perDag = verzamelPerDag(p);
      delen.push(schakelaar());
      if (s.klaar) delen.push(omgevingBlok());
      if (s.klaar) delen.push(filterRij(perDag));
      delen.push(navigatie(p));
      if (!gedekt(p.start, p.eind)) {
        if (s.fouten[maandStart(p.start) + '|' + maandEind(p.eind)]) delen.push(melding('De kalender is nu niet bereikbaar.'));
        else delen.push(h('p', { klas: 'kal-laden', role: 'status', tekst: 'De kalender wordt opgehaald...' }));
      } else {
        if (s.weergave !== 'lijst') delen.push(rooster(p, perDag));
        delen.push(lijstTerugval(p));
      }
      if (s.klaar) delen.push(agendaRegel());
    }
    var frag = document.createDocumentFragment();
    delen.forEach(function (d) { if (d) frag.appendChild(d); });
    var actief = document.activeElement;
    var focus = actief && root.contains(actief) ? actief.getAttribute('data-focus') : null;
    root.classList.toggle('kal-als-lijst', s.weergave === 'lijst');
    root.textContent = '';
    root.appendChild(frag);
    herstelFocus(focus);
    scrollNaarDag();
    stuurHoogte();
    toonDagbanner();
    meldDagOpnieuw();
  }

  /* Het scherm wordt opnieuw opgebouwd: de focus blijft op hetzelfde bedieningselement, na een pijltoets op de nieuwe dag. */
  function herstelFocus(focus) {
    var doel = null;
    if (s.focusDag) doel = root.querySelector('[data-datum="' + s.focusDag + '"]');
    if (doel) s.focusDag = null;
    else if (focus) doel = Array.prototype.filter.call(root.querySelectorAll('[data-focus]'), function (e) { return e.getAttribute('data-focus') === focus; })[0];
    if (doel) doel.focus({ preventScroll: true });
  }
  /* Staat het raster in beeld (breed, niet de weergave Lijst)? */
  function metRaster() { return root.classList.contains('kal-breed') && s.weergave !== 'lijst'; }

  /* De dagbanner van de gekozen dag staat er (of er is er geen): het dagblok eenmaal in beeld brengen, ook in de pagina eromheen. */
  function toonDagbanner() {
    if (!s.wacht || s.wacht !== s.gekozen || !Object.prototype.hasOwnProperty.call(s.banners, s.wacht)) return;
    var breed = metRaster();
    var blok = breed ? root.querySelector('.kal-daglijst') : (root.querySelector('.kal-lijst .kal-dagbanner') || root.querySelector('.kal-lijst [data-dag="' + s.wacht + '"]'));
    if (!blok) return;
    s.wacht = null;
    dagNr += 1;
    var dag = s.gekozen;
    meldDag(function () {
      if (metRaster()) return root.querySelector('.kal-daglijst');
      return root.querySelector('.kal-lijst .kal-dagbanner') || root.querySelector('.kal-lijst [data-dag="' + dag + '"]');
    }, !breed || blok.getBoundingClientRect().bottom > window.innerHeight);
  }

  /** Telefoon: zet de gevraagde dag (of de eerstvolgende dag met items) bovenaan in de eigen pagina. Alleen scroll binnen dit document, nooit de bovenliggende pagina. */
  function scrollNaarDag() {
    if (!s.scrollNaar || !s.klaar) return;
    var wens = s.scrollNaar;
    if (!root.querySelector('.kal-lijst')) return; /* de maand is nog niet opgehaald: straks opnieuw */
    s.scrollNaar = null;
    if (metRaster()) {
      var blok = wens === gevraagd && root.querySelector('.kal-daglijst');
      if (blok) meldDag(function () { return root.querySelector('.kal-daglijst'); }, blok.getBoundingClientRect().bottom > window.innerHeight);
      return;
    }
    var koppen = root.querySelectorAll('.kal-lijst [data-dag]');
    var doel = null;
    for (var i = 0; i < koppen.length; i++) {
      if (koppen[i].getAttribute('data-dag') >= wens) { doel = koppen[i]; break; }
    }
    if (!doel) return;
    var doelDag = doel.getAttribute('data-dag');
    if (wens === gevraagd) meldDag(function () { return root.querySelector('.kal-lijst [data-dag="' + doelDag + '"]'); }, true);
    else scrolNaar(doel);
  }

  function scrolNaar(el) {
    try { window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - 4)); } catch (e) { /* geen scroll is geen ramp */ }
  }

  /*
   * De dag uit ?dag= in beeld: in dit document scrollen, en de bovenliggende pagina de plek melden. Een iframe op volle
   * hoogte kan zelf niet scrollen; of de pagina eromheen iets met dit bericht doet, bepaalt zij.
   * De plek kan na de eerste melding nog verschuiven (opmaak, lettertype, tekening, nieuwe opbouw): enkele seconden lang
   * meten we opnieuw, tot de bezoeker zelf iets doet. `zoek` geeft het blok zoals het er nu staat.
   */
  function dagY(el) { return Math.max(0, Math.round(el.getBoundingClientRect().top + window.pageYOffset)); }
  function stuurDag() {
    try { window.parent.postMessage({ type: 'kalender-dag', y: laatsteDagY, nr: dagNr }, '*'); } catch (e) { /* werkt ook zonder */ }
  }
  function meldDag(zoek, scrollen) {
    var el = zoek();
    if (!el) return;
    var y = dagY(el);
    if (scrollen) scrolNaar(el);
    laatsteDagY = y;
    volgDag = { zoek: zoek, tot: Date.now() + 8000 };
    stuurDag();
  }
  function meldDagOpnieuw() {
    if (!volgDag || Date.now() > volgDag.tot) return;
    var el = volgDag.zoek();
    if (!el) return;
    var y = dagY(el);
    if (y === laatsteDagY) return;
    laatsteDagY = y;
    stuurDag();
  }
  /* De bezoeker doet zelf iets in de kalender: niet meer bijsturen, hier niet en niet in de pagina eromheen. */
  function bezoekerBezig() {
    volgDag = null;
    if (window.parent === window) return;
    try { window.parent.postMessage({ type: 'kalender-stop' }, '*'); } catch (e) { /* werkt ook zonder */ }
  }
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (soort) {
    window.addEventListener(soort, bezoekerBezig, { capture: true, passive: true });
  });
  /* De tekening van de dagbanner (en andere beelden) kan later komen dan de eerste meting. */
  root.addEventListener('load', function () { stuurHoogte(); meldDagOpnieuw(); }, true);

  /* De pagina eromheen luistert soms pas na onze eerste berichten: op haar vraag sturen we hoogte en plek van de dag nog eens. */
  var laatsteDagY = null;
  var volgDag = null;
  var dagNr = 0; /* telt de dagkeuzes met dagbanner, zodat de pagina eromheen per keuze eenmaal scrolt */
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent || window.parent === window || !ev.data || ev.data.type !== 'kalender-vraag') return;
    meldDagOpnieuw();
    if (laatsteDagY !== null) stuurDag();
    laatsteHoogte = 0;
    stuurHoogte();
  });

  /* ---------- hoogte naar de bovenliggende pagina ---------- */

  var laatsteHoogte = 0;
  function stuurHoogte() {
    var hoogte = Math.ceil(document.body.getBoundingClientRect().height);
    if (hoogte === laatsteHoogte) return;
    laatsteHoogte = hoogte;
    try { window.parent.postMessage({ type: 'kalender-hoogte', hoogte: hoogte }, '*'); } catch (e) { /* werkt ook zonder */ }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(function () { stuurHoogte(); meldDagOpnieuw(); }).observe(document.body);

  start();
})();
