// Debug helper: inspect Chat + Session state for a specific chatId
// Usage: node scripts/debugChatStatus.js <chatId>

require('dotenv').config();
const prisma = require('../src/db');

async function main() {
  const chatId = process.argv[2] ? String(process.argv[2]).trim() : null;
  if (!chatId) {
    console.error('Usage: node scripts/debugChatStatus.js <chatId>');
    process.exitCode = 2;
    return;
  }

  const [chat, session] = await Promise.all([
    prisma.chat.findUnique({ where: { chatId } }).catch(() => null),
    prisma.session.findUnique({ where: { chatId } }).catch(() => null)
  ]);

  const messages = session && session.data && Array.isArray(session.data.messages)
    ? session.data.messages
    : [];

  console.log(
    JSON.stringify(
      {
        chatId,
        chat: chat
          ? {
              status: chat.status,
              optIn: chat.optIn,
              lastSeenAt: chat.lastSeenAt
            }
          : null,
        session: session
          ? {
              state: session.state,
              updatedAt: session.updatedAt,
              messagesCount: messages.length,
              lastDirections: messages.slice(-10).map((m) => m && m.direction).filter(Boolean),
              lastMessage: messages.length ? messages[messages.length - 1] : null
            }
          : null
      },
      null,
      2
    )
  );
}

main()
  .catch((e) => {
    console.error('DEBUG_CHAT_STATUS_ERROR', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await prisma.$disconnect();
    } catch {
      // ignore
    }
  });
