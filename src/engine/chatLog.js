const prisma = require('../db');
const logger = require('../logger');

// In-memory fallback for chat history.
// This keeps follow-ups coherent even if DB persistence is misconfigured at runtime.
// It is best-effort and process-local (won't survive restarts / multi-instance).
const inMemoryMessagesByChat = new Map();

function getMaxMessages() {
  return parseInt(process.env.CHAT_LOG_MAX_MESSAGES || '60', 10);
}

function getMaxChats() {
  return parseInt(process.env.CHAT_LOG_INMEM_MAX_CHATS || '5000', 10);
}

function appendInMemory(chatId, direction, message) {
  const now = new Date().toISOString();
  const maxMessages = getMaxMessages();
  const prev = inMemoryMessagesByChat.get(chatId) || [];
  const nextAll = [
    ...prev,
    {
      direction: direction || 'system',
      message: message || '',
      at: now
    }
  ];
  const next = (Number.isFinite(maxMessages) && maxMessages > 0)
    ? nextAll.slice(-maxMessages)
    : nextAll;

  // Refresh insertion order so we can evict oldest chats.
  if (inMemoryMessagesByChat.has(chatId)) inMemoryMessagesByChat.delete(chatId);
  inMemoryMessagesByChat.set(chatId, next);

  const maxChats = getMaxChats();
  if (Number.isFinite(maxChats) && maxChats > 0) {
    while (inMemoryMessagesByChat.size > maxChats) {
      const oldestKey = inMemoryMessagesByChat.keys().next().value;
      if (!oldestKey) break;
      inMemoryMessagesByChat.delete(oldestKey);
    }
  }
}

/**
 * Append a message to the per-chat log stored in Session.data.messages.
 * This avoids schema changes and keeps history centralized.
 * direction: 'user' | 'bot' | 'agent' | 'system'
 */
async function appendChatMessage(chatId, direction, message) {
  try {
    // Always keep a process-local history so follow-ups still work even if DB writes fail.
    appendInMemory(chatId, direction, message);

    const now = new Date().toISOString();
    const session = await prisma.session.findUnique({ where: { chatId } });
    const prevData = (session && session.data) ? session.data : {};
    const prevMessages = Array.isArray(prevData.messages) ? prevData.messages : [];

    const maxMessages = getMaxMessages();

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
    logger.warn(
      {
        chatId,
        err: err && err.message ? err.message : String(err),
        code: err && err.code ? err.code : undefined
      },
      '[ChatLog] Failed to append chat message'
    );
  }
}

/**
 * Get ordered messages for a chat from Session.data.messages.
 */
async function getChatMessages(chatId) {
  try {
    const session = await prisma.session.findUnique({ where: { chatId } });
    const data = session && session.data ? session.data : {};
    const messages = Array.isArray(data.messages) ? data.messages : [];
    if (messages && messages.length > 0) return messages;
  } catch (err) {
    logger.warn(
      {
        chatId,
        err: err && err.message ? err.message : String(err),
        code: err && err.code ? err.code : undefined
      },
      '[ChatLog] Failed to read chat messages from DB'
    );
  }

  const inMem = inMemoryMessagesByChat.get(chatId);
  return Array.isArray(inMem) ? inMem : [];
}

module.exports = {
  appendChatMessage,
  getChatMessages
};
