require('dotenv').config();

const { query } = require('../src/engine/ragEngine');

async function main() {
  const question = process.argv.slice(2).join(' ').trim();
  if (!question) {
    console.log('Usage: node scripts/testRagQuery.js <question>');
    process.exit(2);
  }

  const result = await query(question, 6);
  console.log('\n=== QUESTION ===');
  console.log(question);
  console.log('\n=== ANSWER ===');
  console.log(result.answer);
  console.log('\n=== SOURCE ===');
  console.log(result.source);
  console.log('\n=== CONTEXTS (top) ===');
  for (const c of result.contexts || []) {
    const preview = String(c.chunk || '').replace(/\s+/g, ' ').slice(0, 200);
    console.log(`- trainingId=${c.trainingId} score=${(c.score * 100).toFixed(1)}% preview=${preview}`);
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
