// Creates .env with a random encryption key. Never overwrites an existing one.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('.env already exists. Nothing changed.');
} else {
  writeFileSync('.env', readFileSync('.env.example', 'utf8').replace(/^DATA_KEY=$/m, `DATA_KEY=${randomBytes(32).toString('base64')}`));
  console.log('Created .env with a new key. Keep a safe copy of DATA_KEY: without it, saved names and photos cannot be read.');
}
