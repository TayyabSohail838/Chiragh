// Turns train_dr.py ("# %%" cells) into a Kaggle notebook: node training/to_notebook.mjs [--rehearsal] [--ddr-only]
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const rehearsal = process.argv.includes('--rehearsal'), ddrOnly = process.argv.includes('--ddr-only');
const text = readFileSync(new URL('train_dr.py', here), 'utf8')
  .replace(/^EXTRA = True/m, ddrOnly ? 'EXTRA = False' : 'EXTRA = True')
  .replace(/^SMOKE = False/m, rehearsal ? 'SMOKE = True' : 'SMOKE = False').replace(/\r\n/g, '\n');
const cells = text.split(/^# %%/m).slice(1).map((block, i) => {
  const newline = block.indexOf('\n');
  const markdown = block.slice(0, newline).includes('[markdown]');
  let body = block.slice(newline + 1).trim();
  if (markdown) body = body.replace(/^# ?/gm, '');
  const source = body.split(/(?<=\n)/);
  const id = `cell-${i}`;
  return markdown
    ? { cell_type: 'markdown', id, metadata: {}, source }
    : { cell_type: 'code', id, metadata: {}, execution_count: null, outputs: [], source };
});
const notebook = {
  cells,
  metadata: {
    kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
    language_info: { name: 'python' },
  },
  nbformat: 4,
  nbformat_minor: 5,
};
writeFileSync(new URL(rehearsal ? 'rehearsal.ipynb' : ddrOnly ? 'train_ddr_only.ipynb' : 'train_dr.ipynb', here), JSON.stringify(notebook, null, 1));
console.log(`${cells.length} cells written`);
