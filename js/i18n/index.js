// i18n registry. Dictionary modules (js/i18n/*.js) call register({en:{}, ta:{}}) on import.
// t(key, vars): {name} placeholders; falls back to English, then to the key itself.
import { getLangPref, setLangPref } from '../core/store.js';

export const DICT = { en: {}, ta: {} };
let lang = getLangPref() === 'ta' ? 'ta' : 'en';
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export function register(dict) {
  Object.keys(dict || {}).forEach(l => { DICT[l] = Object.assign(DICT[l] || {}, dict[l]); });
}
export function getLang() { return lang; }
export function setLang(l) {
  lang = l === 'ta' ? 'ta' : 'en';
  setLangPref(lang);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
export function t(key, vars = {}) {
  const s = (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
}
