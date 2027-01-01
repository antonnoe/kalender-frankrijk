import { stuur } from '../lib/vercel.js';

// Eén afspraak voor de eigen agenda: /api/afspraak?id=<id>&datum=JJJJ-MM-DD
export default async function handler(req, res) {
  await stuur(req, res, '/api/afspraak');
}
