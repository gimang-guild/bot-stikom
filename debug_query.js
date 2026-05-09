const fs = require('fs');
const path = require('path');
const { query, getChunkEntities, isExactEntityMismatch, computeExactEntityMatchScore, isGlobalWaveDiscountChunk } = require('./src/engine/ragEngine');
const DATA_DIR = path.join(__dirname, 'src', 'data');
const INDEX_PATH = path.join(DATA_DIR, 'rag_index.json');
const normalizeWaveLabel = (value) => {
  let text = String(value || '').toLowerCase();
  const m = /gelombang\s*(khusus|[0-9]+|[ivx]+)(?:\s*([a-c]))?/i.exec(text);
  if (!m) return null;
  const num = m[1].toUpperCase();
  const suffix = m[2] ? m[2].toUpperCase() : '';
  if (/^khusus$/i.test(num)) return 'KHUSUS';
  const romanMap = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6', VII: '7', VIII: '8', IX: '9', X: '10' };
  const normalized = romanMap[num] || num;
  return normalized + suffix;
};
const normalizeWaveGroup = (value) => {
  if (!value) return null;
  if (/^khusus$/i.test(value)) return 'KHUSUS';
  const numMatch = /^([1-9][0-9]?)/.exec(String(value));
  return numMatch ? numMatch[1] : null;
};
(async () => {
  const q = 'biaya prodi si gelombang 1A?';
  const res = await query(q);
  console.log('RESULT', res && res.answer ? res.answer.slice(0,200) : res);
  let index = [];
  try { index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf-8') || '[]'); } catch (e) { console.error('LOAD INDEX ERR', e.message); }
  const entities = { intent: 'COST', program: 'SI', wave: '1A', waveGroup: '1' };
  console.log('ENT', entities);
  const matches = index.filter(item => {
    const chunk = String(item.chunk || '').toLowerCase();
    return chunk.includes('gelombang 1') || chunk.includes('gelombang 1a') || chunk.includes('potongan biaya pendaftaran') || chunk.includes('potongan dpp') || chunk.includes('diskon') || chunk.includes('biaya pendaftaran');
  });
  console.log('MATCHES', matches.length);
  for (let i = 0; i < Math.min(40, matches.length); i += 1) {
    const item = matches[i];
    console.log('---');
    console.log('filename:', item.filename);
    console.log('program:', item.program, 'wave:', item.wave, 'chunkType:', item.chunkType);
    console.log(item.chunk && item.chunk.slice(0,260));
  }
})();
