// Test sending a message via WhatsAppBusinessProvider (WATI mode when WHATSAPP_API_ENDPOINT contains 'wati')
// Usage: node scripts/testWatiSend.js <toChatId> [message]

const dotenv = require('dotenv');
dotenv.config({
  path:
    process.env.DOTENV_CONFIG_PATH ||
    ((String(process.env.NODE_ENV || '').toLowerCase() === 'production') ? '.env.production' : '.env')
});

const { WhatsAppBusinessProvider } = require('../src/providers/whatsappBusinessProvider');

async function main() {
  const toChatId = process.argv[2] ? String(process.argv[2]).trim() : null;
  const message = process.argv[3] ? String(process.argv.slice(3).join(' ')) : `ping ${new Date().toISOString()}`;

  if (!toChatId) {
    console.error('Usage: node scripts/testWatiSend.js <toChatId> [message]');
    process.exitCode = 2;
    return;
  }

  const apiKey = process.env.WHATSAPP_API_KEY;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

  const provider = new WhatsAppBusinessProvider(apiKey, phoneNumberId, businessAccountId);

  try {
    const resp = await provider.sendMessage(toChatId, message);
    console.log('SEND_OK', resp);
  } catch (e) {
    console.error('SEND_ERROR', e && e.message ? e.message : e);
  }
}

main();
