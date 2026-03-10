const prisma = require('../db');
const logger = require('../logger');
const { sanitizeWhatsappText } = require('../utils/textSanitizer');

// Broadcast Scheduler - memproses broadcast yang dijadwalkan
class BroadcastScheduler {
  constructor(provider, interval = 10000) {
    this.provider = provider;
    this.interval = interval; // check every 10 seconds
    this.isRunning = false;
  }

  // Start scheduler
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    logger.info({ interval: this.interval }, '[BroadcastScheduler] Started');
    this.scheduleCheck();
  }

  // Stop scheduler
  stop() {
    this.isRunning = false;
    logger.info('[BroadcastScheduler] Stopped');
  }

  // Recursive check loop
  scheduleCheck() {
    if (!this.isRunning) return;
    
    setTimeout(() => {
      this.processScheduled().catch(err => {
        logger.error({ err: err.message }, '[BroadcastScheduler Error]');
      });
      this.scheduleCheck();
    }, this.interval);
  }

  // Check dan proses broadcast yang sudah waktunya
  async processScheduled() {
    try {
      // Ambil broadcast yang status = 'queued' atau 'scheduled' dan waktunya sudah tiba
      const now = new Date();
      const candidates = await prisma.broadcast.findMany({
        where: {
          status: { in: ['queued', 'scheduled'] },
          scheduledAt: { lte: now }
        },
        take: 5 // ambil beberapa kandidat untuk diclaim satu per satu
      });

      for (const candidate of candidates) {
        try {
          // Coba claim secara atomik: ubah status menjadi in_progress hanya jika
          // masih queued/scheduled. updateMany mengembalikan count yang bisa
          // dipakai untuk mengetahui apakah klaim berhasil (multi-instance safe).
          const result = await prisma.broadcast.updateMany({
            where: {
              id: candidate.id,
              status: { in: ['queued', 'scheduled'] },
              scheduledAt: { lte: now }
            },
            data: { status: 'in_progress' }
          });

          if (!result || result.count === 0) {
            // Sudah diklaim oleh instance lain
            continue;
          }

          // Ambil record terbaru setelah klaim
          const broadcast = await prisma.broadcast.findUnique({ where: { id: candidate.id } });
          if (!broadcast) continue;

          await this.processBroadcast(broadcast);
        } catch (err) {
          logger.error({ err: err.message, candidateId: candidate.id }, '[BroadcastScheduler] claim/process error');
        }
      }
    } catch (err) {
      logger.error({ err: err.message }, '[BroadcastScheduler] processScheduled error');
    }
  }

  // Process satu broadcast
  async processBroadcast(broadcast) {
    try {
      logger.info({ id: broadcast.id }, '[BroadcastScheduler] Processing broadcast');

      // NOTE: status sudah di-set menjadi 'in_progress' oleh caller (claim atomik).

      // Tentukan recipient list
      let recipients = [];
      if (broadcast.recipientList === 'all_opted_in') {
        // Ambil semua chat yang belum opt-out
        const chats = await prisma.chat.findMany({
          where: { optIn: true },
          select: { chatId: true }
        });
        recipients = chats.map(c => c.chatId);
      } else if (broadcast.recipientList) {
        try {
          if (Array.isArray(broadcast.recipientList)) {
            recipients = broadcast.recipientList;
          } else if (typeof broadcast.recipientList === 'string') {
            // Legacy: recipientList stored as JSON stringified array.
            recipients = JSON.parse(broadcast.recipientList);
          } else {
            // Prisma Json can also return objects; treat unknown shapes as empty.
            recipients = [];
          }
        } catch (e) {
          logger.error({ err: e.message, broadcastId: broadcast.id }, '[BroadcastScheduler] Invalid recipientList JSON');
          recipients = [];
        }
      }

      logger.info({ broadcastId: broadcast.id, recipients: recipients.length }, '[BroadcastScheduler] Sending broadcast');

      // Kirim ke setiap recipient dengan retry + exponential backoff
      const maxRetries = parseInt(process.env.MAX_SEND_RETRIES || '3', 10);
      const baseDelay = parseInt(process.env.BASE_SEND_DELAY_MS || '100', 10);

      let sentCount = 0;
      let failedCount = 0;

      for (const chatId of recipients) {
        let attempts = 0;
        let lastError = null;
        const outboundBody = sanitizeWhatsappText(broadcast.body);

        while (attempts < maxRetries) {
          try {
            await this.provider.sendMessage(chatId, outboundBody);

            await prisma.broadcastLog.create({
              data: {
                broadcastId: broadcast.id,
                chatId,
                status: 'sent',
                sentAt: new Date()
              }
            });

            sentCount++;
            lastError = null;
            break; // sukses
          } catch (err) {
            attempts++;
            lastError = err;
            logger.warn({ chatId, attempt: attempts, err: err.message }, '[BroadcastScheduler] send attempt failed');

            if (attempts < maxRetries) {
              const delay = Math.pow(2, attempts) * baseDelay;
              await new Promise(resolve => setTimeout(resolve, delay));
              continue;
            }
          }
        }

        if (lastError) {
          logger.error({ chatId, err: lastError.message }, '[BroadcastScheduler] Failed to send after retries');
          await prisma.broadcastLog.create({
            data: {
              broadcastId: broadcast.id,
              chatId,
              status: 'failed',
              error: lastError.message
            }
          });
          failedCount++;
        }

        // Throttle between messages a little to avoid provider limits
        await new Promise(resolve => setTimeout(resolve, baseDelay));
      }

      // Update broadcast status ke completed
      await prisma.broadcast.update({
        where: { id: broadcast.id },
        data: {
          status: 'completed',
          sentCount,
          failedCount,
          completedAt: new Date()
        }
      });

      logger.info({ broadcastId: broadcast.id, sentCount, failedCount }, '[BroadcastScheduler] Broadcast completed');
    } catch (err) {
      logger.error({ err: err.message, broadcastId: broadcast.id }, '[BroadcastScheduler] processBroadcast error');
      
      // Mark sebagai failed
      await prisma.broadcast.update({
        where: { id: broadcast.id },
        data: { status: 'failed' }
      }).catch(() => {});
    }
  }
}

module.exports = { BroadcastScheduler };
