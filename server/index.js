import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const production = process.env.NODE_ENV === 'production';
if (production && !process.env.SETUP_CODE) { console.error('Set SETUP_CODE so strangers cannot create your shop first.'); process.exit(1); }
const port = process.env.PORT || 3000;
createApp({
  file: process.env.DB_FILE || 'khata.db',
  setupCode: process.env.SETUP_CODE || '',
  secure: production,
  dist: fileURLToPath(new URL('../client/dist', import.meta.url))
}).listen(port, () => console.log(`Pasal Khata on http://localhost:${port}`));
