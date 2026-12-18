// Boot: log queue, router. Dictionaries are imported by index.html before this file.
import { initLogger } from './core/logger.js';
import { initRouter } from './core/router.js';
initLogger();
initRouter();
