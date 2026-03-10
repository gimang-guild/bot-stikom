const prisma = require('../db');
const logger = require('../logger');

/**
 * Append a message to the per-chat log stored in Session.data.messages.
 * This avoids schema changes and keeps history centralized.
 * direction: 'user' | 'bot' | 'agent' | 'system'
 */
async function appendChatMessage(chatId, direction, message) {
  try {
    const now = new Date().toISOString();
    const session = await prisma.session.findUnique({ where: { chatId } });
    const prevData = (session && session.data) ? session.data : {};
    const prevMessages = Array.isArray(prevData.messages) ? prevData.messages : [];

    const maxMessages = parseInt(process.env.CHAT_LOG_MAX_MESSAGES || '60', 10);

    const newMessagesAll = [
      ...prevMessages,
      {
        direction: direction || 'system',
        message: message || '',
        at: now
      }
    ];

    // Keep only the last N messages to avoid growing Session.data indefinitely.
    const newMessages = (Number.isFinite(maxMessages) && maxMessages > 0)
      ? newMessagesAll.slice(-maxMessages)
      : newMessagesAll;

    const newData = {
      ...prevData,
      messages: newMessages
    };

    if (session) {
      await prisma.session.update({
        where: { chatId },
        data: { data: newData }
      });
    } else {
      await prisma.session.create({
        data: {
          chatId,
          state: 'root',
          data: newData
        }
      });
    }
  } catch (err) {
    logger.warn({ err: err.message, chatId }, '[ChatLog] Failed to append chat message');
  }
}

/**
 * Get ordered messages for a chat from Session.data.messages.
 */
async function getChatMessages(chatId) {
  const session = await prisma.session.findUnique({ where: { chatId } });
  const data = session && session.data ? session.data : {};
  const messages = Array.isArray(data.messages) ? data.messages : [];
  return messages;
}

module.exports = {
  appendChatMessage,
  getChatMessages
};
