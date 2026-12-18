// IMD adapter: placeholder, not wired into the app.
// Checked 18 Dec 2026: https://api.imd.gov.in/api/v1/districtnowcast?id=1 returns 401 {"error":"API key missing"}.
// The app is a static page in a public repo, so an IMD key cannot live in the browser. To use IMD:
//   1. get a key from IMD (registration process and terms not yet checked),
//   2. call IMD from the Apps Script backend (key in Script Properties) and expose a `?type=nowcast&district=` route,
//   3. implement getNowcast below against that route and map categories to NowcastItem (provider.js).
// IMD nowcasts are categories (e.g. light rain, thunderstorm), not rainfall amounts, so they cannot replace
// daily rain for the "looks watered" rule. Show them, when added, as the authoritative alert.
export function createImdProvider() {
  const off = { ok: false, source: 'imd', error: 'IMD not configured (needs API key via backend proxy)' };
  return {
    name: 'imd',
    async getDaily() { return off; },
    async getCurrent() { return off; },
    async getNowcast() { return off; }
  };
}
