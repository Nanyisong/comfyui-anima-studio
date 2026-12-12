// The page: the studio puts its pages together.

import { setup, t } from './i18n/index.js';

// The texts come first: modules ask for them while they are being loaded
await setup(JSON.parse(localStorage.getItem('anima_studio') ?? '{}').language);
const { Studio } = await import('./studio.js');

const studio = new Studio();
studio.start().catch((error) => studio.status(t('app.loadFailed', { error: error.message })));
