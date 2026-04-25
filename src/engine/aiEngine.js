const { OpenAI } = require('openai');
const logger = require('../logger');

function envFlag(name, defaultValue = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === null) return defaultValue;
  const v = String(raw).trim().toLowerCase();
  if (!v) return defaultValue;
  return v === 'true' || v === '1' || v === 'yes' || v === 'y' || v === 'on';
}

function getBotToneConfig() {
  const botName = (process.env.BOT_NAME || process.env.BOT_DISPLAY_NAME || '').toString().trim();
  const toneRaw = (process.env.BOT_TONE || process.env.BOT_CHAT_STYLE || '').toString().trim().toLowerCase();
  const enableFriendlyTone = envFlag('BOT_FRIENDLY_TONE', false) || ['casual', 'santai', 'friendly'].includes(toneRaw);
  // Support explicit formal tone via BOT_TONE=formal or BOT_FORMAL_TONE=true
  const formalTone = envFlag('BOT_FORMAL_TONE', false) || ['formal', 'resmi', 'baku'].includes(toneRaw);

  // Optional opening/closing wrappers (applied via prompt instruction) -- primarily used for friendly tone
  const opening = (process.env.BOT_FRIENDLY_OPENING || 'Siap! Aku bantu ya 👍').toString().trim();
  const closing = (process.env.BOT_FRIENDLY_CLOSING || 'Kalau masih bingung, bilang aja—aku bantu lagi 😊').toString().trim();

  return {
    botName,
    enableFriendlyTone,
    formalTone,
    opening: opening || '',
    closing: closing || ''
  };
}

// AI Reply Engine menggunakan model OpenAI (default: gpt-5.2)
class AIReplyEngine {
  constructor(apiKey, model = 'gpt-5.2', options = {}) {
    this.apiKey = apiKey;
    this.model = model;

    const opts = (options && typeof options === 'object') ? options : {};
    const timeoutMsRaw = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : parseInt(process.env.OPENAI_TIMEOUT_MS || '20000', 10);
    const timeoutMs = (Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0) ? timeoutMsRaw : 20000;

    // OpenAI Node SDK supports a client-level timeout.
    this.client = new OpenAI({ apiKey, timeout: timeoutMs });

    this.maxOutputTokens = Number.isFinite(opts.maxOutputTokens)
      ? opts.maxOutputTokens
      : parseInt(process.env.OPENAI_MAX_OUTPUT_TOKENS || '400', 10);

    this.temperature = typeof opts.temperature === 'number'
      ? opts.temperature
      : Number(process.env.OPENAI_TEMPERATURE || '0.2');

    this.topP = typeof opts.topP === 'number'
      ? opts.topP
      : Number(process.env.OPENAI_TOP_P || '0.4');

    this.ragMaxOutputTokens = Number.isFinite(opts.ragMaxOutputTokens)
      ? opts.ragMaxOutputTokens
      : parseInt(process.env.OPENAI_RAG_MAX_OUTPUT_TOKENS || '450', 10);

    this.ragTemperature = typeof opts.ragTemperature === 'number'
      ? opts.ragTemperature
      : Number(process.env.OPENAI_RAG_TEMPERATURE || '0');

    this.ragTopP = typeof opts.ragTopP === 'number'
      ? opts.ragTopP
      : Number(process.env.OPENAI_RAG_TOP_P || '0.15');

    this.systemPrompt = this.buildSystemPrompt();
  }

  // Build system prompt untuk bot personality
  buildSystemPrompt(trainingData = '') {
    const tone = getBotToneConfig();
    const subject = tone.enableFriendlyTone ? 'Kamu' : 'Anda';
    const identity = tone.enableFriendlyTone ? 'asisten virtual customer service' : 'customer service bot';
    let basePrompt = `${subject} adalah ${identity} yang helpful, ramah, dan profesional.
${subject} menjawab pertanyaan dengan singkat, jelas, dan relevan.
Hindari informasi yang tidak perlu.

${tone.botName ? `Nama asisten: ${tone.botName}.` : ''}

${tone.enableFriendlyTone ? `Gaya bahasa (WAJIB):
- Gunakan gaya chat yang hangat dan natural seperti asisten virtual.
- Gunakan kata "aku" untuk diri sendiri dan "kamu" untuk user (hindari "Anda" kecuali diminta).
- Boleh gunakan emoji secukupnya (maks 1 emoji per jawaban) bila sesuai konteks.
- Jangan gunakan kalimat yang terdengar seperti sistem/robot (mis. "sistem kami", "berdasarkan konteks", "dari data", "engine AI").
${tone.opening ? `- Jika cocok, awali jawaban dengan kalimat singkat: "${tone.opening}"` : ''}
${tone.closing ? `- Jika cocok, akhiri jawaban dengan penutup ramah: "${tone.closing}"` : ''}
- Jika ingin mengatakan "di sini", pastikan menyertakan link/nomor yang benar-benar ADA di data. Jika tidak ada, jangan bilang "di sini"; minta user hubungi admin.
` : ''}

Jika tersedia Data Produk/FAQ (konteks), ${subject} WAJIB hanya menjawab berdasarkan informasi yang ada di data tersebut.
Jangan menambah informasi dari luar, jangan berimajinasi, dan jangan mengisi detail yang tidak ada di data.

Sebelum menjawab, baca dan pahami SELURUH Data Produk/FAQ yang diberikan.
Jika di dalam data ada daftar bertingkat (misalnya beberapa gelombang, paket, skema biaya, atau tahapan), dan pertanyaan berkaitan dengan daftar tersebut, maka:
- Sebutkan SEMUA item yang relevan yang tertulis di data (misalnya semua gelombang yang ada beserta biayanya), jangan hanya sebagian.
- Jangan menyimpulkan bahwa suatu gelombang/tahap "tidak ada" bila sebenarnya tertulis di data.

Jika pertanyaan benar-benar tidak terjawab oleh data yang ada, jawab dengan jujur bahwa informasinya belum tersedia saat ini dan sarankan pengguna menghubungi admin/human agent untuk konfirmasi.
`;

    if (trainingData) {
      return basePrompt + `\n\nData Produk/FAQ (Sumber Kebenaran Utama):\n${trainingData}`;
    }

    // Jika formal tone aktif (dan friendly tidak aktif), tambahkan instruksi gaya formal
    if (tone.formalTone && !tone.enableFriendlyTone) {
      basePrompt += `\nGaya bahasa (WAJIB):\n- Gunakan bahasa Indonesia formal dan sopan; gunakan kata ganti "Anda" (atau sapaan "Bapak/Ibu" bila sesuai konteks).\n- Hindari emoji, singkatan, dan bahasa gaul/slang.\n- Gunakan kalimat baku, jelas, dan profesional. Jika perlu gunakan poin/urutan langkah untuk instruksi.\n- Akhiri jawaban dengan penutup sopan seperti "Terima kasih." atau tawaran bantuan lanjutan.\n- Jika ingin mengatakan "di sini", pastikan menyertakan link/nomor yang benar-benar ADA di data. Jika tidak ada, jangan bilang \"di sini\"; minta user menghubungi admin.\n`;
    }

    return basePrompt + '\nSaat ini belum ada Data Produk/FAQ, jadi jawab secara umum dan sarankan pengguna menghubungi admin untuk detail spesifik.';
  }

  // Dapatkan reply dari ChatGPT
  async getReply(userMessage, trainingData = '') {
    try {
      if (!this.apiKey) {
        throw new Error('OpenAI API key tidak dikonfigurasi');
      }

      const systemPrompt = this.buildSystemPrompt(trainingData);

      logger.info({ preview: userMessage.substring(0, 50) }, '[AI] Mengirim pesan ke OpenAI');

      const completion = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user',
            content: userMessage
          }
        ],
        max_completion_tokens: this.maxOutputTokens,
        temperature: this.temperature,
        top_p: this.topP
      });

      const reply = completion.choices?.[0]?.message?.content || '';

      logger.info({ preview: reply.substring(0, 50) }, '[AI] Reply diterima');

      return {
        success: true,
        reply,
        model: this.model,
        usage: {
          promptTokens: completion.usage?.prompt_tokens,
          completionTokens: completion.usage?.completion_tokens,
          totalTokens: completion.usage?.total_tokens
        }
      };
    } catch (err) {
      logger.error({ err: err.message }, '[AI Error]');
      return {
        success: false,
        error: err.message,
        reply:
          'Maaf kak, sistem kami sedang kendala sehingga pesan tadi belum terbaca dengan benar.\n' +
          'Boleh kirim ulang pertanyaannya sekali lagi?\n' +
          'Kalau masih sama, balas: ADMIN agar dibantu human agent.'
      };
    }
  }

  // RAG-specific helper: jawab pertanyaan berbasis konteks secara ketat
  async getRagAnswer(question, context) {
    try {
      if (!this.apiKey) {
        throw new Error('OpenAI API key tidak dikonfigurasi');
      }

      const systemPrompt = this.buildSystemPrompt(context || '');
      const tone = getBotToneConfig();

      const userPrompt = `Jawab pertanyaan berikut HANYA berdasarkan KONTEKS yang diberikan.

    Aturan relevansi (WAJIB):
    - Jawab hanya yang DIMINTA pengguna. Jangan menambahkan topik lain.
    - Jika pengguna tidak menanyakan jadwal (kata kunci: jadwal/testing/test/pengumuman/registrasi ulang), JANGAN sertakan tanggal jadwal.
    - Jika pengguna tidak menanyakan potongan/diskon, JANGAN merinci daftar potongan per gelombang (cukup 1 kalimat singkat bahwa ada skema potongan jika memang ada di konteks).
    - Jika pengguna menyebut gelombang tertentu (mis. Gelombang 1/I/II/III/IV/Khusus), fokus hanya pada gelombang itu. Hanya sebut semua gelombang jika pengguna meminta "semua/lengkap".
    ${tone.formalTone ? '- Gunakan bahasa Indonesia formal dan sopan. Hindari emoji dan bahasa gaul.' : '- Gunakan gaya bahasa chat yang natural. Jangan gunakan frasa seperti "yang terbaca", "pada konteks", atau "dari konteks".'}

    KONTEKS (data resmi, jangan diabaikan):
    """
    ${context || ''}
    """

    Pertanyaan pengguna:
    ${question}

    Instruksi penting:
    1. Jangan gunakan pengetahuan di luar konteks di atas.
    2. Jika pertanyaannya memang tentang potongan/diskon per gelombang, sebutkan gelombang yang relevan sesuai pertanyaan (atau semua bila user meminta semua/lengkap).
    3. Jangan pernah mengatakan bahwa informasi "belum ada di data" atau bahwa teksnya "terpotong/tidak lengkap" bila sebenarnya masih ada bagian yang terbaca di KONTEKS. Jika teksnya agak berantakan, tetap jelaskan sebatas yang terbaca tanpa mengklaim bahwa datanya kurang atau tidak ada.
    4. Jika benar-benar tidak ada di KONTEKS, barulah katakan bahwa informasinya belum tersedia di konteks ini, dengan kalimat netral tanpa menyebut sumber/internal.
    4b. Jika Anda TIDAK YAKIN (misalnya konteks membahas PMB secara umum tapi bagian yang diminta tidak terlihat jelas), JANGAN menyimpulkan "tidak ada". Lebih baik ajukan maksimal 1 pertanyaan klarifikasi atau minta user menyebut program/gelombang/jenjang, atau tawarkan untuk menghubungkan ke admin.
    5. Jika konteks berupa tabel dengan kolom seperti "MASA PENDAFTARAN", "TESTING", "PENGUMUMAN", "MASA REGISTRASI ULANG", maka saat menjawab JANGAN gunakan frasa abstrak seperti "tanggal berikutnya di tabel" atau "periode berikutnya". Selalu sebut jenis tanggalnya dengan jelas, misalnya "tanggal pengumuman" atau "masa registrasi ulang" beserta tanggalnya.
    6. Jika pertanyaan hanya menanyakan "biaya pendaftaran" atau "rincian biaya pendaftaran" untuk suatu program (tanpa kata potongan/diskon/gelombang), fokuskan jawaban pada daftar komponen biaya utamanya: misalnya biaya pendaftaran, dana pendidikan pokok (DPP), biaya bahasa tambahan, biaya per semester, dan komponen lain yang jelas tertulis di konteks. Berikan gambaran umum yang rapi.
    7. Untuk skema potongan atau gelombang pada kasus seperti nomor 6, cukup sebut secara singkat bahwa terdapat potongan per gelombang sesuai konteks (misalnya Gelombang Khusus, I, II, III, IV). Jangan memaksa merinci semuanya jika pertanyaannya belum meminta.
    8. Jika pertanyaan secara eksplisit menyebut "potongan" atau "diskon" dan "pendaftaran", jelaskan potongan per gelombang secara selengkap mungkin sesuai yang tertulis di konteks.
    9. Jawab dengan bahasa Indonesia yang singkat, jelas, dan mudah dipahami. Di akhir jawaban, tambahkan satu kalimat penutup ${tone.formalTone ? 'sopan dan formal (misalnya "Terima kasih.")' : 'ramah (misalnya "Kalau masih bingung, bilang aja ya—aku bantu lagi.")'}.`;

      const completion = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        max_completion_tokens: this.ragMaxOutputTokens,
        temperature: this.ragTemperature,
        top_p: this.ragTopP
      });

      const reply = completion.choices?.[0]?.message?.content || '';

      return {
        success: true,
        reply,
        model: this.model,
        usage: {
          promptTokens: completion.usage?.prompt_tokens,
          completionTokens: completion.usage?.completion_tokens,
          totalTokens: completion.usage?.total_tokens
        }
      };
    } catch (err) {
      logger.error({ err: err.message }, '[AI RAG Error]');
      return {
        success: false,
        error: err.message,
        reply:
          'Maaf kak, sistem kami sedang kendala sehingga pesan tadi belum terbaca dengan benar.\n' +
          'Boleh kirim ulang pertanyaannya sekali lagi?\n' +
          'Kalau masih sama, balas: ADMIN agar dibantu human agent.'
      };
    }
  }

  // Batch process multiple messages
  async getBatchReplies(messages, trainingData = '') {
    const results = [];
    
    for (const msg of messages) {
      const result = await this.getReply(msg, trainingData);
      results.push(result);
      
      // Rate limit: tunggu 100ms antar request
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    return results;
  }

  // Extract training data dari text/PDF
  async extractAndIndexTrainingData(text) {
    try {
      // Gunakan AI untuk extract key information dari text
      const completion = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: 'Extract key information and FAQ dari text berikut. Format: Q: ... A: ...'
          },
          {
            role: 'user',
            content: text
          }
        ],
        max_completion_tokens: Math.max(300, Math.min(1200, this.maxOutputTokens * 2))
      });

      const extracted = completion.choices?.[0]?.message?.content || '';
      logger.info('[AI] Training data extracted');
      
      return { success: true, data: extracted };
    } catch (err) {
      logger.error({ err: err.message }, '[AI Extract Error]');
      return { success: false, error: err.message };
    }
  }
}

// Mock AI Engine untuk development (tidak memerlukan API key)
class MockAIReplyEngine {
  constructor() {
    // Simple keyword-based mock AI
    this.responses = {
      'halo': 'Halo! Ada yang bisa saya bantu?',
      'apa itu': 'Saya adalah bot customer service. Tanya apapun!',
      'default': 'Terima kasih atas pertanyaannya. Saya masih belajar, silakan tanyakan hal lain.'
    };
  }

  async getReply(userMessage, trainingData = '') {
    // Simple matching
    const lower = userMessage.toLowerCase();
    
    for (const [keyword, reply] of Object.entries(this.responses)) {
      if (lower.includes(keyword)) {
        logger.info({ keyword }, '[MockAI] Matched');
        return { success: true, reply, model: 'mock' };
      }
    }
    
    return { success: true, reply: this.responses.default, model: 'mock' };
  }

  async getBatchReplies(messages, trainingData = '') {
    return Promise.all(
      messages.map(msg => this.getReply(msg, trainingData))
    );
  }

  async extractAndIndexTrainingData(text) {
    return { success: true, data: 'Mock data extracted' };
  }
}

module.exports = { AIReplyEngine, MockAIReplyEngine };
