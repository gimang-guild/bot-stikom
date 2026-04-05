const express = require('express');
const prisma = require('../db');
const logger = require('../logger');
const { getTelegramConfig, isAllowedTelegramChatId, sendTelegramMessage } = require('../utils/telegram');
const {
  consumeIncidentByCode,
  consumeLatestPendingIncident,
} = require('../utils/incidentManager');

function isRepairEnabled() {
  const raw = String(process.env.ENABLE_TELEGRAM_REPAIR || '').trim().toLowerCase();
  if (!raw) return false;
  return raw === 'true' || raw === '1' || raw === 'yes' || raw === 'y' || raw === 'on';
}

function normalizeText(s) {
  return String(s || '').trim();
}

function parseYesMessage(text) {
  const t = normalizeText(text);
  if (!t) return { yes: false, code: null };

  // Accept: "YA" or "YA ABC123" or "/repair ABC123"
  const mRepair = t.match(/^\/(repair|perbaiki)\s+([A-Za-z0-9]{4,16})$/i);
  if (mRepair) return { yes: true, code: String(mRepair[2] || '').toUpperCase() };

  const m = t.match(/^(ya|y|yes)\b(?:\s+([A-Za-z0-9]{4,16}))?$/i);
  if (!m) return { yes: false, code: null };

  const code = m[2] ? String(m[2]).toUpperCase() : null;
  return { yes: true, code };
}

module.exports = function createTelegramRouter(provider) {
  const router = express.Router();

  router.post('/webhook', async (req, res) => {
    // Always ACK Telegram fast.
    res.status(200).send({ ok: true });

    try {
      const cfg = getTelegramConfig();
      const expectedSecret = cfg.webhookSecret;
      if (expectedSecret) {
        const got = String(req.header('x-telegram-bot-api-secret-token') || '').trim();
        if (!got || got !== expectedSecret) {
          logger.warn('[TelegramWebhook] Rejected: bad secret token');
          return;
        }
      }

      const update = req.body || {};
      const msg = update.message || update.edited_message || null;
      if (!msg) return;

      const fromChatId = msg && msg.chat && (msg.chat.id !== undefined && msg.chat.id !== null)
        ? String(msg.chat.id)
        : '';

      if (!fromChatId || !isAllowedTelegramChatId(fromChatId)) {
        logger.warn({ fromChatId }, '[TelegramWebhook] Ignored message from non-allowed chat');
        return;
      }

      const text = normalizeText(msg.text || '');
      if (!text) return;

      const { yes, code } = parseYesMessage(text);
      if (!yes) return;

      const incident = code ? consumeIncidentByCode(code) : consumeLatestPendingIncident();
      if (!incident) {
        await sendTelegramMessage('Tidak ada incident pending yang bisa direpair (mungkin sudah expired).', { chatId: fromChatId });
        return;
      }

      if (!isRepairEnabled()) {
        await sendTelegramMessage(
          `Repair diterima untuk incident ${incident.code}, tapi ENABLE_TELEGRAM_REPAIR belum aktif di server.`,
          { chatId: fromChatId }
        );
        return;
      }

      const actionType = incident.action && incident.action.type ? String(incident.action.type) : 'none';

      if (actionType === 'restart') {
        await sendTelegramMessage(`OK. Menjalankan repair: restart proses. (incident ${incident.code})`, { chatId: fromChatId });

        // Give webhook & outbound message a moment before exiting.
        setTimeout(() => {
          // Exit non-zero so PM2/Docker restarts.
          process.exit(1);
        }, 1500);

        return;
      }

      if (actionType === 'handover') {
        const chatId = incident.action && incident.action.chatId ? String(incident.action.chatId) : '';
        if (!chatId) {
          await sendTelegramMessage(`Incident ${incident.code} tidak punya chatId untuk handover.`, { chatId: fromChatId });
          return;
        }

        try {
          await prisma.chat.upsert({
            where: { chatId },
            create: { chatId, status: 'HUMAN', lastSeenAt: new Date() },
            update: { status: 'HUMAN' }
          });
        } catch (e) {
          await sendTelegramMessage(
            `Gagal set chat ${chatId} ke HUMAN: ${e && e.message ? e.message : String(e)}`,
            { chatId: fromChatId }
          );
          return;
        }

        // Notify user in WhatsApp (best-effort)
        try {
          if (provider && typeof provider.sendMessage === 'function') {
            await provider.sendMessage(
              chatId,
              'Terima kasih. Chat ini akan dibantu admin/human agent (bot tidak membalas otomatis).\n' +
              'Jika ingin kembali ke bot kapan saja, balas: BOT.'
            );
          }
        } catch (e) {
          // ignore
        }

        await sendTelegramMessage(`OK. Repair: chat ${chatId} dipindah ke HUMAN. (incident ${incident.code})`, { chatId: fromChatId });
        return;
      }

      await sendTelegramMessage(`Incident ${incident.code} tidak memiliki aksi repair yang dikenal: ${actionType}`, { chatId: fromChatId });
    } catch (err) {
      logger.error({ err: err && err.message ? err.message : String(err) }, '[TelegramWebhook] handler error');
      try {
        const update = req.body || {};
        const msg = update.message || update.edited_message || null;
        const fromChatId = msg && msg.chat && (msg.chat.id !== undefined && msg.chat.id !== null)
          ? String(msg.chat.id)
          : null;
        if (fromChatId && isAllowedTelegramChatId(fromChatId)) {
          await sendTelegramMessage('Webhook error internal saat memproses perintah repair.', { chatId: fromChatId });
        }
      } catch {
        // ignore
      }
    }
  });

  return router;
};
