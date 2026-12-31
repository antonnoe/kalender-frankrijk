import { stuur } from '../lib/vercel.js';

// Middelpunten van de departementen: /api/departementen
export default async function handler(req, res) {
  await stuur(req, res, '/api/departementen');
}
