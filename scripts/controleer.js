// Controleert alle data van Kalender Frankrijk en meldt fouten in gewoon Nederlands.
// Draait bij elke push (GitHub Action controle.yml). Een fout geeft een rood kruis met de melding; Vercel bouwt wel door, het fout blok wordt overgeslagen en /api/status meldt ok:false.

import { laadAlles } from '../lib/laden.js';
import { controleerNaamdagen } from '../lib/naamdag.js';
import { vandaagParijs } from '../lib/datum.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { laadVerhalen } from '../lib/verhalen.js';
import { ROOT } from '../lib/laden.js';

const res = laadAlles(process.env.KALENDER_ROOT || undefined, { vandaag: vandaagParijs() });
if (res.naamdagen) res.fouten.push(...controleerNaamdagen(res.naamdagen));
else res.waarschuwingen.push('data/naamdagen.json ontbreekt: de API geeft dan geen naamdag');
// dagverhalen (data/verhalen): technische controle; een fout daar telt mee
{
  const root = process.env.KALENDER_ROOT || ROOT;
  let beelden = null;
  try { beelden = new Set(JSON.parse(readFileSync(join(root, 'data', 'dagbanner-beelden.json'), 'utf8')).beelden); } catch { /* geen lijst: niet controleren */ }
  const v = laadVerhalen(root, { itemIds: new Set(res.items.map((i) => i.id)), beelden });
  res.fouten.push(...v.fouten); res.waarschuwingen.push(...v.waarschuwingen);
  if (v.verhalen.length) console.log(`${v.verhalen.length} dagverhalen (${v.verhalen.filter((x) => x.status === 'gecontroleerd').length} gecontroleerd).`);
}
for (const w of res.waarschuwingen) console.log(`Let op: ${w}`);
for (const f of res.fouten) console.log(`FOUT: ${f}`);
const eigen = res.items.filter((i) => i.herkomst === 'eigen').length;
console.log(`\n${res.items.length} items geladen (${eigen} uit data/rubrieken, de rest uit ingelezen bronnen).`);
if (res.fouten.length) {
  console.log(`${res.fouten.length} fout(en) gevonden. Verbeter het genoemde bestand en sla het opnieuw op.`);
  process.exit(1);
}
console.log('Alles in orde.');
