const path = require('path');
const engine = require(path.join(__dirname, '..', 'src', 'engine', 'ragEngine'));
const item = {
  chunk: 'PROGRAM STUDI SISTEM KOMPUTER TA 2025/2026 Gelombang 1A\nPendaftaran 500.000\nDana Pendidikan Pokok (DPP) 11.000.000',
  filename: 'PMB_2025_SK.pdf',
  updatedAt: new Date().toISOString(),
  source: 'upload',
  embedding: Array(64).fill(0)
};
const q = 'berapa biaya prodi sk gelombang 1A?';
const qe = { intent: 'COST', program: 'SK', wave: '1A', waveGroup: '1', academicYear: '2025', campus: 'BALI' };
console.log('entities:', engine.getChunkEntities(item));
console.log('parsed:', engine.parseFeeStructureFromChunk(item, qe));
console.log('feeStruct:', engine.parseFeeStructure([item], qe));
console.log('exactEntityMismatch:', engine.isExactEntityMismatch(qe, engine.getChunkEntities(item), item.chunk));
