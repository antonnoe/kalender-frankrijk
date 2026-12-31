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
  schakelRubriek, bepaalWeergave, paneelNaIndex, leesMeerTekst, leesDagParam,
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
      fetch(url, { credentials: 'omit', signal: ac ? ac.signal : undefined })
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
    rubrieken: [],
    items: {},
    vensters: [],
    bezig: {},
    klaar: false,
    fout: false,
    vensterFout: false,
    scrollNaar: null,
    banners: {}, /* per datum: de dagbanner van Nederlanders.fr, of null. Leeg zolang die pagina niets stuurt. */
    wacht: gevraagd, /* de gekozen dag die nog in beeld gebracht moet worden */
  };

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

  function zorg() {
    if (!s.klaar) return;
    var p = periode();
    if (gedekt(p.start, p.eind)) return;
    var van = maandStart(p.start);
    var tot = maandEind(p.eind);
    if (s.bezig[van + '|' + tot]) return;
    s.vensterFout = false;
    laadVenster(van, tot).then(teken, function () { s.vensterFout = true; teken(); });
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
  function verzamelPerDag(p) {
    var perDag = {};
    Object.keys(s.items).forEach(function (id) {
      var item = s.items[id];
      item.voorkomens.forEach(function (vk) {
        if (vk.van >= p.start && vk.van <= p.eind) (perDag[vk.van] = perDag[vk.van] || []).push({ item: item, vk: vk });
        else if (vk.van < p.start && vk.tot >= p.start) (perDag[p.start] = perDag[p.start] || []).push({ item: item, vk: vk, loopt: true });
      });
    });
    Object.keys(perDag).forEach(function (d) { perDag[d].sort(vergelijk); });
    return perDag;
  }
  function vergelijk(a, b) {
    var ta = a.item.tijd || ''; var tb = b.item.tijd || '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return String(a.item.titel).localeCompare(String(b.item.titel), 'nl');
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
      return kn('kal-schakel-knop', tekst, {
        'aria-pressed': s.weergave === w ? 'true' : 'false',
        onclick: function () { if (s.gekozen) s.anker = s.gekozen; s.weergave = w; s.open = null; teken(); zorg(); },
      });
    }
    return h('div', { klas: 'kal-schakel', role: 'group', 'aria-label': 'Weergave' }, [stuk('maand', 'Maand'), stuk('week', 'Week')]);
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
      kn('kal-pijl', '‹', { 'aria-label': 'Vorige ' + eenheid, onclick: function () { verschuif(-1); } }),
      h('h2', { klas: 'kal-titel', 'aria-live': 'polite', tekst: titelTekst(p) }),
      kn('kal-vandaag', 'Vandaag', { onclick: function () { s.scrollNaar = vandaag; kies(vandaag); } }),
      kn('kal-pijl', '›', { 'aria-label': 'Volgende ' + eenheid, onclick: function () { verschuif(1); } }),
    ]);
  }

  function verschuif(n) {
    var p = periode();
    var nieuw = p.soort === 'maand' ? verschuifMaand(p.start, n) : plus(p.start, 7 * n);
    /* bladeren kiest geen dag: geen detailpaneel tot de gebruiker een dag aanklikt */
    s.anker = nieuw; s.gekozen = null; s.open = null; teken(); zorg();
  }
  function kies(iso) { s.wacht = iso; s.anker = iso; s.gekozen = iso; s.open = null; teken(); zorg(); meldGekozen(iso); }

  /*
   * Dagbanner van Nederlanders.fr. Alleen de pagina eromheen, op een van deze adressen, mag hem sturen; het plaatje moet daar
   * ook vandaan komen. Alle tekst gaat als tekst in de pagina. Zonder bericht verandert er niets (InfoPoche, Infofrankrijk).
   */
  var BANNER_HERKOMST = ['https://www.nederlanders.fr', 'https://nlfr-v2.vercel.app'];
  function bannerUrl(u) {
    if (typeof u !== 'string') return null;
    try { var url = new URL(u); return BANNER_HERKOMST.indexOf(url.origin) >= 0 ? url.href : null; } catch (e) { return null; }
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (window.parent === window || ev.source !== window.parent || BANNER_HERKOMST.indexOf(ev.origin) < 0) return;
    if (!d || d.type !== 'nlfr-dagbanner' || !/^\d{4}-\d{2}-\d{2}$/.test(d.dag || '')) return;
    var src = d.geen ? null : bannerUrl(d.src);
    var nieuw = src ? { src: src, alt: schoon(d.alt), regel: schoon(d.regel), naam: schoon(d.naam), noot: schoon(d.noot) } : null;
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
      ]),
    ]);
  }

  /* Aan de pagina eromheen (alleen als die er is): deze dag is gekozen. Niets anders dan de datum. */
  function meldGekozen(iso) {
    if (window.parent === window) return;
    try { window.parent.postMessage({ type: 'kalender-gekozen', datum: iso }, '*'); } catch (e) { /* werkt ook zonder */ }
  }

  function toetsDag(ev, iso) {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); kies(iso); return; }
    var stap = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!stap) return;
    ev.preventDefault();
    kies(plus(iso, stap));
  }

  function filterRij(perDag) {
    var heeft = rubriekenMetItems(perDag);
    var ids = s.rubrieken.map(function (r) { return r.id; });
    s.aan.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    function chip(id, tekst) {
      var actief = id === '' ? !s.aan.length : s.aan.indexOf(id) >= 0;
      var leeg = id !== '' && !heeft[id] && !actief;
      var props = { 'aria-pressed': actief ? 'true' : 'false' };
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
      onclick: function (ev) { ev.stopPropagation(); if (s.gekozen !== dag) s.wacht = dag; s.gekozen = dag; s.open = s.open === sleutel ? null : sleutel; teken(); meldGekozen(dag); },
    }, [puntjeVoor(e), h('span', { klas: 'kal-mini-titel', tekst: schoon(e.item.titel) })]);
  }

  function dagCel(dag, entries, isWeek) {
    var iso = dag.datum;
    var gekozen = iso === s.gekozen;
    var x = lees(iso);
    var getoond = entries.slice(0, isWeek ? MAX_IN_CEL_WEEK : MAX_IN_CEL_MAAND);
    var meer = entries.length - getoond.length;
    var kop = h('span', { klas: 'kal-celkop' }, [
      isWeek ? h('span', { klas: 'kal-celdagnaam', tekst: DAG_KORT[(new Date(Date.UTC(x.j, x.m - 1, x.d)).getUTCDay() + 6) % 7] }) : null,
      h('span', { klas: 'kal-celnr', tekst: String(x.d) }),
    ]);
    var inhoud = h('span', { klas: 'kal-celitems' }, getoond.map(function (e) { return itemMini(e, iso); }).concat(meer > 0 ? [h('span', { klas: 'kal-meer', tekst: '+' + meer + ' meer' })] : []));
    return h('div', {
      klas: 'kal-cel' + (dag.inMaand ? '' : ' kal-buiten') + (iso === vandaag ? ' kal-nu' : '') + (gekozen ? ' kal-gekozen' : ''),
      role: 'button', 'aria-pressed': gekozen ? 'true' : 'false', 'aria-label': dagLabel(iso),
      tabindex: gekozen ? '0' : '-1',
      onclick: function () { kies(iso); },
      onkeydown: function (ev) { toetsDag(ev, iso); },
    }, [kop, inhoud]);
  }

  function rooster(p, perDag) {
    var dagen = p.soort === 'maand' ? maandDagen(s.anker) : weekDagen(s.anker);
    var koppen = DAG_KORT.map(function (d) { return h('div', { klas: 'kal-dagkop', 'aria-hidden': 'true', tekst: d }); });
    var na = paneelNaIndex(dagen, s.gekozen);
    var kids = koppen.slice();
    dagen.forEach(function (dag, i) {
      kids.push(dagCel(dag, filterPerRubriek(perDag[dag.datum] || [], s.aan), p.soort === 'week'));
      if (i === na) kids.push(daglijst(perDag)); /* breed: het detailpaneel direct onder de weekrij van de gekozen dag */
    });
    return h('div', { klas: 'kal-rooster' + (p.soort === 'week' ? ' kal-rooster-week' : ''), role: 'group', 'aria-label': titelTekst(p) }, kids);
  }

  function metaRegel(e) {
    var delen = [rubriekNaam(e.item.rubriek)];
    if (e.item.tijd) delen.push(e.item.tijd);
    if (!isHeelFrankrijk(e.item.gebied)) delen.push(gebiedTekst(e.item.gebied));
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
    return h('div', { klas: 'kal-detail', role: 'region', 'aria-label': 'Detail' }, delen);
  }

  function itemRij(e, dag) {
    var sleutel = e.item.id + '|' + e.vk.van;
    return kn('kal-rij', null, {
      'aria-pressed': s.open === sleutel ? 'true' : 'false',
      onclick: function () { s.open = s.open === sleutel ? null : sleutel; teken(); meldGekozen(dag); },
    }, [puntjeVoor(e), h('span', { klas: 'kal-rijtekst' }, [
      h('span', { klas: 'kal-rijtitel', tekst: schoon(e.item.titel) }),
      h('span', { klas: 'kal-rijmeta', tekst: metaRegel(e) }),
    ])]);
  }

  /** Het paneel van de gekozen dag (breed): de volledige lijst van die dag, een geopend item toont zijn details direct onder zichzelf. */
  function daglijst(perDag) {
    var lijst = filterPerRubriek(perDag[s.gekozen] || [], s.aan);
    var gebied = h('div', { klas: 'kal-daglijst', role: 'region', 'aria-label': dagLabel(s.gekozen) });
    var banner = dagBanner(s.gekozen);
    if (banner) gebied.appendChild(banner);
    gebied.appendChild(h('h3', { klas: 'kal-dagtitel', tekst: dagLabel(s.gekozen) }));
    if (!lijst.length) gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: s.aan.length ? 'Niets in ' + aanNamen() + ' op deze dag.' : 'Niets op deze dag.' }));
    else lijst.forEach(function (e) {
      gebied.appendChild(itemRij(e, s.gekozen));
      if (s.open === e.item.id + '|' + e.vk.van) {
        var det = detailPaneel();
        if (det) { det.className += ' kal-detail-inline'; gebied.appendChild(det); }
      }
    });
    return gebied;
  }

  /** Lijst per dag (telefoon): bij een maand alle dagen met items, bij een week de dagen van de week. Een geopend item toont zijn details direct eronder. */
  function lijstTerugval(p, perDag) {
    var dagen = p.soort === 'maand'
      ? dagenMetItems(maandDagen(s.anker).filter(function (d) { return d.inMaand; }).map(function (d) { return d.datum; }), perDag, s.aan, filterPerRubriek)
      : weekDagen(s.anker).map(function (d) { return d.datum; });
    var toch = s.gekozen && (s.gekozen === gevraagd || s.banners[s.gekozen]) ? s.gekozen : null; /* deze dag staat er ook als er niets op valt */
    if (p.soort === 'maand' && toch && dagen.indexOf(toch) < 0) dagen = dagen.concat(toch).sort();
    var gebied = h('div', { klas: 'kal-lijst' });
    var getoond = 0;
    dagen.forEach(function (d) {
      var lijst = filterPerRubriek(perDag[d] || [], s.aan);
      var uitAdres = d === gevraagd && d === s.gekozen; /* de dag uit ?dag= staat er ook als er niets op valt */
      var banner = dagBanner(d);
      if (!lijst.length && d !== toch) return;
      getoond += lijst.length;
      var kop = h('h3', { klas: 'kal-dagtitel', tekst: dagLabel(d), 'data-dag': d, onclick: function () {
        /* met dagbanner verhuist die mee naar de aangeklikte dag */
        if (Object.keys(s.banners).length && s.gekozen !== d) kies(d); else meldGekozen(d);
      } });
      if (d === vandaag) kop.className += ' kal-dagtitel-nu';
      if (uitAdres) kop.className += ' kal-dagtitel-gekozen';
      if (banner) gebied.appendChild(banner);
      gebied.appendChild(kop);
      if (!lijst.length) gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: s.aan.length ? 'Niets in ' + aanNamen() + ' op deze dag.' : 'Niets op deze dag.' }));
      lijst.forEach(function (e) {
        gebied.appendChild(itemRij(e, d));
        if (s.open === e.item.id + '|' + e.vk.van) {
          var det = detailPaneel();
          if (det) { det.className += ' kal-detail-inline'; gebied.appendChild(det); }
        }
      });
    });
    if (!getoond && !gebied.firstChild) gebied.appendChild(h('p', { klas: 'kal-leeg', tekst: s.aan.length ? 'Niets in ' + aanNamen() + (p.soort === 'maand' ? ' in deze maand.' : ' op deze dagen.') : (p.soort === 'maand' ? 'Niets in deze maand.' : 'Niets op deze dagen.') }));
    return gebied;
  }

  function melding(tekst) {
    return h('div', { klas: 'kal-melding', role: 'alert' }, [
      h('p', { tekst: tekst }),
      kn('kal-opnieuw', 'Opnieuw proberen', { onclick: function () { if (s.klaar) { s.vensterFout = false; zorg(); } else start(); } }),
    ]);
  }

  function agendaRegel() {
    var regels = [h('li', {}, [externeLink(API + '/ical/alles.ics', 'Hele kalender', 'kal-link')])];
    s.rubrieken.forEach(function (r) {
      regels.push(h('li', {}, [externeLink(API + '/ical/' + encodeURIComponent(r.id) + '.ics', schoon(r.naam), 'kal-link')]));
    });
    return h('div', { klas: 'kal-abo' }, [
      h('p', { klas: 'kal-abo-kop', tekst: 'Zet een rubriek in je eigen agenda' }),
      h('p', { klas: 'kal-abo-uitleg', tekst: 'Klik op een rubriek en je agenda-app vraagt of je de kalender wilt toevoegen. De agenda werkt zichzelf daarna bij.' }),
      h('ul', { klas: 'kal-abo-lijst' }, regels),
    ]);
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
      if (s.klaar) delen.push(filterRij(perDag));
      delen.push(navigatie(p));
      if (s.vensterFout) delen.push(melding('De kalender is nu niet bereikbaar.'));
      else if (!gedekt(p.start, p.eind)) delen.push(h('p', { klas: 'kal-laden', role: 'status', tekst: 'De kalender wordt opgehaald...' }));
      else {
        delen.push(rooster(p, perDag));
        delen.push(lijstTerugval(p, perDag));
      }
      if (s.klaar) delen.push(agendaRegel());
    }
    var frag = document.createDocumentFragment();
    delen.forEach(function (d) { if (d) frag.appendChild(d); });
    root.textContent = '';
    root.appendChild(frag);
    scrollNaarDag();
    stuurHoogte();
    toonDagbanner();
    meldDagOpnieuw();
  }

  /* De dagbanner van de gekozen dag staat er (of er is er geen): het dagblok eenmaal in beeld brengen, ook in de pagina eromheen. */
  function toonDagbanner() {
    if (!s.wacht || s.wacht !== s.gekozen || !Object.prototype.hasOwnProperty.call(s.banners, s.wacht)) return;
    var breed = root.classList.contains('kal-breed');
    var blok = breed ? root.querySelector('.kal-daglijst') : (root.querySelector('.kal-lijst .kal-dagbanner') || root.querySelector('.kal-lijst [data-dag="' + s.wacht + '"]'));
    if (!blok) return;
    s.wacht = null;
    dagNr += 1;
    var dag = s.gekozen;
    meldDag(function () {
      if (root.classList.contains('kal-breed')) return root.querySelector('.kal-daglijst');
      return root.querySelector('.kal-lijst .kal-dagbanner') || root.querySelector('.kal-lijst [data-dag="' + dag + '"]');
    }, !breed || blok.getBoundingClientRect().bottom > window.innerHeight);
  }

  /** Telefoon: zet de gevraagde dag (of de eerstvolgende dag met items) bovenaan in de eigen pagina. Alleen scroll binnen dit document, nooit de bovenliggende pagina. */
  function scrollNaarDag() {
    if (!s.scrollNaar || !s.klaar) return;
    var wens = s.scrollNaar;
    if (!root.querySelector('.kal-lijst')) return; /* de maand is nog niet opgehaald: straks opnieuw */
    s.scrollNaar = null;
    if (root.classList.contains('kal-breed')) {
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
