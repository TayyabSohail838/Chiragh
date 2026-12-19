import { join, resolve } from 'node:path';
import { buildApp } from './app.ts';
import { Store, Vault } from './db.ts';
import { loadEyeModel } from './vision.ts';

const { DATA_DIR = './data', MODEL_DIR = './models', DATA_KEY = '', PORT = '4000', HOST = '127.0.0.1', CORS_ORIGINS = '' } = process.env;
const vault = new Vault(DATA_KEY);
const db = new Store(DATA_DIR);
const model = await loadEyeModel(MODEL_DIR);
const app = await buildApp({ db, vault, model, photoDir: join(DATA_DIR, 'photos'), webDir: resolve(import.meta.dirname, '../../app'), corsOrigins: CORS_ORIGINS.split(',').filter(Boolean), logger: true });
app.log.info(model ? `Eye model ${model.info.version} loaded (research only)` : 'No eye model installed: photos will wait for a doctor');
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { await app.close(); db.close(); process.exit(0); });
await app.listen({ port: Number(PORT), host: HOST });
