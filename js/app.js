// Boot: live thresholds (team view Settings), log queue, router. Dictionaries are imported by index.html before this file.
import { loadSettings } from './settings.js';
import { initLogger } from './core/logger.js';
import { initRouter } from './core/router.js';
await loadSettings();
initLogger();
initRouter();
