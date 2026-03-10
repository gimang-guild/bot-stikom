const EventEmitter = require('eventemitter3');

class WhatsAppProvider extends EventEmitter {
  constructor() {
    super();
  }

  async sendMessage(chatId, message) {
    throw new Error('sendMessage not implemented');
  }

  // Simulate receiving a message (only in mock provider)
  simulateIncoming(chatId, text) {
    this.emit('message', { chatId, text, fromMock: true, ts: Date.now() });
  }
}

class MockWhatsAppProvider extends WhatsAppProvider {
  constructor() {
    super();
  }

  async sendMessage(chatId, message) {
    // In mock mode we just log and emit a sent event
    console.log(`[MockProvider] Sending to ${chatId}: ${message}`);
    this.emit('sent', { chatId, message, ts: Date.now() });
    return { success: true };
  }
}

module.exports = { WhatsAppProvider, MockWhatsAppProvider };
