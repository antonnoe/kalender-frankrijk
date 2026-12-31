import { stuur } from '../lib/vercel.js';

// Dagverhalen per maand: /api/verhalen?maand=JJJJ-MM
export default async function handler(req, res) {
  await stuur(req, res, '/api/verhalen');
}
