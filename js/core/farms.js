// Tester logins (29 Dec): the farm_id cell in the Users tab may hold one farm (every farmer), a list ("f01, f03") or "all".
// More than one farm = the app shows a farm list under the header. "all" leaves out the demo farm; name it to include it.
let list = null;
export async function farmList() {
  if (!list) {
    const r = await fetch('data/farms.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('farms.json ' + r.status);
    list = await r.json();
  }
  return list;
}
export function isMulti(cell) { return /^\s*all\s*$/i.test(cell || '') || /[,;\s]/.test(String(cell || '').trim()); }
// cell text + known farms -> farm ids, in farms.json order
export function pickFarms(cell, farms) {
  if (/^\s*all\s*$/i.test(cell || '')) return farms.map(f => f.farm_id).filter(id => !/^demo/.test(id));
  const want = String(cell || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
  return farms.map(f => f.farm_id).filter(id => want.includes(id.toLowerCase()));
}
