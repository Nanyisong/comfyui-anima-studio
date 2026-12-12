// Puts the Russian texts of the interface into use, as the page does before it loads its
// modules: import this first in a test that meets the texts.
import { readFileSync } from 'node:fs';

import { install } from '../web/i18n/index.js';

const read = (code) => JSON.parse(readFileSync(new URL(`../web/i18n/${code}.json`, import.meta.url), 'utf-8'));

install('ru', read('ru'), read('en'));
