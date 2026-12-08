// Departement uit een Franse postcode in tekst, en de parameter `dep` van /api/vandaag.
// Bij twijfel geen uitkomst: een verkeerd departement is erger dan geen.

/** Departementsnummer bij een postcode van vijf cijfers, of null (onbekend, buitenlands, Monaco, ongeldig). */
export function departementVanPostcode(pc) {
  const p = String(pc);
  if (!/^\d{5}$/.test(p)) return null;
  const twee = Number(p.slice(0, 2));
  if (twee === 20) {
    const n = Number(p.slice(0, 3));
    if (n <= 201) return '2A';   // 20000-20199
    if (n <= 206) return '2B';   // 20200-20699
    return null;                  // 207xx-209xx bestaan niet
  }
  if (twee === 97) { const d = p.slice(0, 3); return ['971', '972', '973', '974', '975', '976'].includes(d) ? d : null; }
  if (twee === 98) { const d = p.slice(0, 3); return ['984', '985', '986', '987', '988'].includes(d) ? d : null; } // 98000 is Monaco
  if (twee >= 1 && twee <= 95) return p.slice(0, 2);
  return null;
}

/**
 * Het departement uit een tekst (adres, locatie). Alleen een getal van precies vijf cijfers telt. Komen er meerdere
 * postcodes voor die naar verschillende departementen wijzen, dan is het onzeker en is de uitkomst null.
 */
export function departementUitTekst(tekst) {
  const gevonden = new Set();
  for (const m of String(tekst ?? '').matchAll(/(?<![\d.])\d{5}(?![\d])/g)) {
    const d = departementVanPostcode(m[0]);
    if (d) gevonden.add(d);
  }
  return gevonden.size === 1 ? [...gevonden][0] : null;
}

const DEP = /^(?:0[1-9]|1\d|2[1-9]|[3-8]\d|9[0-5]|2[AB]|97[1-6]|98[4-8])$/;

/**
 * De query-parameter `dep` van /api/vandaag. Geeft { modus: 'geen' } of { modus: 'dep', dep } of null (parameter ontbreekt).
 * Een ongeldige waarde (leeg, "20", "abc", dubbel opgegeven) wordt behandeld als `geen`: liever geen lokale activiteit
 * dan een activiteit uit een ander departement.
 */
export function leesDep(waarde) {
  if (waarde === undefined) return null;
  if (typeof waarde !== 'string') return { modus: 'geen' };
  const w = waarde.trim().toUpperCase();
  if (w === 'GEEN') return { modus: 'geen' };
  return DEP.test(w) ? { modus: 'dep', dep: w } : { modus: 'geen' };
}

const RADIUS_AARDE_KM = 6371;
const rad = (g) => (g * Math.PI) / 180;

/** Hemelsbrede afstand in km tussen twee punten (haversine). */
export function afstandKm(lat1, lon1, lat2, lon2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * RADIUS_AARDE_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const WERKGEBIED_MAX = 12;

/**
 * Het werkgebied van een vereniging: de departementsnummers waarvan het middelpunt (zwaartepunt, alleen om te ordenen)
 * hemelsbreed binnen `radius_km` van het middelpunt van de vereniging ligt, op afstand gesorteerd, hooguit 12.
 * `locatie` is {lat, lon, radius_km}, `centra` is {<dep>: [lat, lon]}. Bij onbruikbare invoer of geen treffer: null.
 */
export function werkgebied(locatie, centra, max = WERKGEBIED_MAX, extra = []) {
  if (!locatie || !centra) return null;
  const { lat, lon, radius_km: straal } = locatie;
  if (![lat, lon, straal].every((x) => typeof x === 'number' && Number.isFinite(x)) || straal <= 0) return null;
  const goed = (c) => Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'number' && Number.isFinite(x));
  const afstand = (dep) => (goed(centra[dep]) ? afstandKm(lat, lon, centra[dep][0], centra[dep][1]) : Infinity);
  // departementen binnen de straal, plus departementen waar de vereniging zelf een event met postcode heeft
  const binnen = Object.keys(centra).filter((dep) => afstand(dep) <= straal);
  const lijst = [...new Set([...binnen, ...extra])]
    .map((dep) => ({ dep, km: afstand(dep) }))
    .sort((a, b) => a.km - b.km || a.dep.localeCompare(b.dep))
    .slice(0, max)
    .map((x) => x.dep);
  return lijst.length ? lijst : null;
}

/** Geldt het werkgebied van dit item (lijst departementsnummers) voor dit departement? */
export const werkgebiedBevat = (item, dep) => Array.isArray(item?.werkgebied) && item.werkgebied.includes(dep);
