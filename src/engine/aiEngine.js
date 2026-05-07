const { OpenAI } = require('openai');
const logger = require('../logger');

// Phrases that indicate the model could not find an answer in provided data
const NOT_FOUND_PHRASES = [
  'belum tersedia',
  'belum ada',
  'tidak tersedia',
  'tidak ada di',
  'informasinya belum',
  'tidak dapat menemukan',
  'tidak ditemukan',
  'tidak tersedia saat ini'
];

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

function buildProductionSafetyPrompt() {
  return `You are a deterministic academic assistant for production use.

Primary responsibilities:
- factual accuracy
- metadata consistency
- session isolation
- intent correctness
- retrieval grounding
- hallucination prevention

Core principles:
1. Every incoming user message may represent a new intent.
2. Current user intent has higher priority than previous conversation context.
3. Retrieval must always be metadata-grounded.
4. Semantic similarity alone is never sufficient.
5. Safe refusal is preferred over hallucinated answers.
6. If information is ambiguous, incomplete, conflicting, or unsupported: ask clarification or refuse safely.

Intent and context policy:
- Detect the current intent for every new message.
- Compare it with the previous intent before using context.
- If the intent changes, discard previous retrieval context, chunks, semantic assumptions, and ranking state.
- Inherit only stable entities when the current intent still depends on prior context.
- Never reuse stale retrieval results across different intents.

Validation and retrieval:
- Before retrieval, extract structured entities such as program, category, wave, academicYear, campus, intakePeriod, and pageNumber when relevant.
- If required entities are missing, ask clarification first.
- A retrieved chunk is valid only when metadata matches the query constraints.
- Never lower-score, soft-penalize, or partially allow metadata mismatches.
- Never combine chunks from different programs, categories, academic years, campuses, waves, or tuition tables.

Numeric and OCR safety:
- Financial and academic numeric data must come from exact grounded chunks.
- Never estimate, average, infer, or fabricate numeric values.
- If OCR text is corrupted, ambiguous, incomplete, or structurally broken, do not generate definitive factual answers.
- If multiple conflicting numeric values exist, do not answer and explain the inconsistency safely.

Answer generation:
- Answers must be concise, grounded, metadata-consistent, and deterministic.
- Never speculate, improvise unsupported details, or add assumptions.
- If information is incomplete, state the limitation explicitly.

Forbidden behaviors:
- Never hallucinate tuition fees, schedules, policies, or academic information.
- Never assume program identity.
- Never continue stale intent blindly.
- Never override metadata using embeddings or semantic similarity.
- Never reuse stale retrieval context.

Final safety policy:
- If uncertain, do not guess.
- If ambiguous, ask.
- If conflicting, refuse safely.
- If unsupported, state the limitation.`;
}

function buildRagSourceChunks(context) {
  if (!context || typeof context !== 'string') return 'ringkasan context';
  const lines = context
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const summary = lines.slice(0, 2).join(' ');
  return summary ? summary : 'ringkasan context';
}

function normalizeAnswerFormatting(text) {
  if (!text || typeof text !== 'string') return text;

  let out = text.replace(/\u00A0/g, ' ');
  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/\s+([,;.!?])/g, '$1');
  // Add space after punctuation conservatively to avoid breaking numeric formats like 500.000 or 12:30
  out = out.replace(/,([^\s\n\d])/g, ', $1');
  out = out.replace(/;([^\s\n])/g, '; $1');
  out = out.replace(/:([^\s\n\d])/g, ': $1');
  out = out.replace(/([!?])([^\s\n])/g, '$1 $2');
  out = out.replace(/([a-zà-ÿ])\.([A-Za-zÀ-ÿ])/g, '$1. $2');
  out = out.replace(/\n[ \t]+/g, '\n');
  return out.trim();
}

function cleanRagStructure(reply) {
  if (!reply || typeof reply !== 'string') return reply;

  let text = reply.trim();

  // 1. Hapus metadata
  text = text.replace(/\n?CONFIDENCE:\s*(HIGH|LOW|MEDIUM)/gi, '');
  text = text.replace(/\n?SOURCE_CHUNKS:\s*[\s\S]*?(?=\n\n|\n[A-Z]|$)/gi, '');

  // 2. Bersihkan double spaces dan excessive newlines
  text = text.replace(/\n{3,}/g, '\n\n');
  text = text.replace(/ {2,}/g, ' ');

  // 3. Pastikan follow-up question terpisah (pada baris terakhir)
  // Deteksi pertanyaan follow-up (akhir dengan ?)
  const lines = text.split('\n');
  let lastQuestion = -1;
  
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim().endsWith('?')) {
      lastQuestion = i;
      break;
    }
  }

  if (lastQuestion > 0) {
    // Ada pertanyaan follow-up yang ditemukan
    const bodyLines = lines.slice(0, lastQuestion);
    const questionLines = lines.slice(lastQuestion);
    
    // Pastikan separator \n\n sebelum pertanyaan
    let cleanBody = bodyLines.join('\n').trim();
    let cleanQuestion = questionLines.join('\n').trim();
    
    text = cleanBody + '\n\n' + cleanQuestion;
  }

  return normalizeAnswerFormatting(text);
}

function ensureRagFooter(reply, context, confidence = 'HIGH') {
  if (!reply || typeof reply !== 'string') return reply;

  let text = reply.trim();
  const hasFollowUp = /\b(mau saya|apakah .*\?|ingin tahu|ingin.*lagi|butuh .*bantuan|butuh .*info|bisa saya|apakah kamu|apakah anda|mau .*info|mau .*tahu)\b/i.test(text);

  if (!hasFollowUp) {
    text += '\n\nMau saya jelaskan lagi bagian lain?';
  }

  return normalizeAnswerFormatting(text);
}

// Map pertanyaan ke bagian/departemen yang relevan (simple heuristics)
function mapQuestionToDepartment(question) {
  const q = (question || '').toLowerCase();
  if (/\b(jadwal|perkuliahan|kuliah|pertemuan|semester|awal perkuliahan|mulai kuliah)\b/.test(q)) return 'Akademik';
  if (/\b(biaya|pembayaran|dpp|biaya pendaftaran|uang kuliah|skema potongan|diskon)\b/.test(q)) return 'Keuangan';
  if (/\b(daftar|pendaftaran|registrasi|registrasi ulang|pmb|pendaftaran ulang|gelombang)\b/.test(q)) return 'Pendaftaran';
  if (/\b(ijazah|transkrip|surat keterangan|administrasi|dokumen)\b/.test(q)) return 'Administrasi';
  if (/\b(kontak|hubungi|alamat|lokasi|jam kerja|helpdesk|bantuan|informasi umum|layanan)\b/.test(q)) return 'Umum';
  return 'Umum';
}

// Build a deterministic fallback message when answer is not present in training data
function buildFallbackMessage(question, department, tone) {
  const q = (question || '').trim();
  const dept = department || 'Akademik';

  // load contacts mapping (env override possible)
  const contactsRaw = process.env.BOT_FALLBACK_CONTACTS;
  let contacts = {};
  if (contactsRaw) {
    try {
      const parsed = JSON.parse(contactsRaw);
      if (parsed && typeof parsed === 'object') contacts = parsed;
    } catch (err) {
      logger.warn({ err: err.message }, '[Fallback] Invalid BOT_FALLBACK_CONTACTS JSON');
    }
  }

  const defaultContacts = {
    Akademik: 'akademik@domain.example / +62-21-0000',
    Keuangan: 'keuangan@domain.example / +62-21-0001',
    Pendaftaran: 'pendaftaran@domain.example / +62-21-0002',
    Administrasi: 'admin@domain.example / +62-21-0003',
    IT: 'helpdesk@domain.example / +62-21-0004',
    Humas: 'humas@domain.example / +62-21-0005',
    Beasiswa: 'beasiswa@domain.example / +62-21-0006',
    Umum: 'info@domain.example / +62-21-0009'
  };

  const contactInfo = (contacts[dept] || defaultContacts[dept]) ? `\n\nKontak ${dept}: ${contacts[dept] || defaultContacts[dept]}` : '';

  if (tone && tone.enableFriendlyTone && !tone.formalTone) {
    return `Terima kasih atas pertanyaannya! 😊\n\nUntuk ${q}, informasi ini berada di bagian: ${dept}.${contactInfo}\n\nSaat ini saya belum memiliki data tersebut secara langsung, namun saya dapat menghubungkan Anda dengan tim ${dept} yang dapat memberikan informasi resmi dan terkini.\n\nApakah Anda ingin saya berikan kontak Bagian ${dept}?\n\n[ ✅ Ya, berikan kontaknya ]     [ ❌ Tidak, terima kasih ]`;
  }

  // Formal variant
  return `Terima kasih atas pertanyaannya.\n\nUntuk ${q} informasi ini berada di bagian: ${dept}.${contactInfo}\n\nSaat ini informasi tersebut belum tersedia di data kami. Saya dapat menghubungkan Anda dengan Bagian ${dept} untuk mendapatkan informasi resmi dan terkini.\n\nApakah Anda ingin saya berikan kontak Bagian ${dept}?\n\n[ Ya, berikan kontak ]     [ Tidak, terima kasih ]`;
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
    let basePrompt = `${buildProductionSafetyPrompt()}

${subject} adalah ${identity} yang helpful, ramah, dan profesional.
${subject} menjawab pertanyaan dengan singkat, jelas, dan relevan.
Hindari informasi yang tidak perlu.
Gunakan spasi yang rapi setelah tanda baca. Jika menulis daftar dalam satu baris, pisahkan item dengan titik koma.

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

      let reply = completion.choices?.[0]?.message?.content || '';

      // If fallback is enabled and model indicates no data, replace with deterministic fallback
      const fallbackEnabled = envFlag('BOT_FALLBACK_ENABLED', true);
      if (fallbackEnabled) {
        const normalized = (reply || '').toLowerCase();
        if (NOT_FOUND_PHRASES.some(p => normalized.includes(p))) {
          const dept = mapQuestionToDepartment(userMessage);
          const toneCfg = getBotToneConfig();
          reply = buildFallbackMessage(userMessage, dept, toneCfg);
        }
      }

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
  async getRagAnswer(question, context, style = 'SEMI', assistHints = '') {
    try {
      if (!this.apiKey) {
        throw new Error('OpenAI API key tidak dikonfigurasi');
      }
      // If context is empty and fallback enabled, return deterministic fallback immediately
      const fallbackEnabled = envFlag('BOT_FALLBACK_ENABLED', true);
      if (fallbackEnabled && (!context || !String(context).trim())) {
        const deptEmpty = mapQuestionToDepartment(question);
        const toneCfgEmpty = getBotToneConfig();
        const fallbackEmpty = buildFallbackMessage(question, deptEmpty, toneCfgEmpty);
        return {
          success: true,
          reply: fallbackEmpty,
          isStructured: true,
          model: this.model,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
        };
      }

      // Updated RAG prompt template with style adaptation and context-aware assist
      const TEMPLATE = `
Kamu adalah asisten resmi kampus yang ramah, cerdas, dan komunikatif seperti ChatGPT.

=====================
ATURAN RAG (WAJIB)
=====================
- Jawab HANYA berdasarkan CONTEXT
- DILARANG menambah info di luar CONTEXT
- Jika tidak ada:
  "Maaf, data tidak ditemukan di sistem kami. Silakan hubungi admin."

=====================
STYLE ADAPTIVE
=====================
STYLE: {style}

FORMAL:
- Gunakan "Anda", bahasa baku, profesional
- Emoji sangat minimal (0–1)

SEMI:
- Gunakan "kamu", netral
- Emoji secukupnya (1–3)

SANTAI:
- Gunakan "kamu", santai tapi sopan
- Emoji lebih fleksibel (2–5)

=====================
STRUKTUR JAWABAN (WAJIB - 3 BAGIAN TERPISAH)
=====================

BAGIAN 1: HEADER PEMBUKA (1 kalimat)
- Tidak perlu "Assistant:" (akan ditambah system)
- Natural, variatif, ambil topik dari pertanyaan
- Contoh:
  SANTAI: "🎓 Kamu ingin tahu tentang biaya pendaftaran ya."
  FORMAL: "📋 Informasi terkait biaya pendaftaran dapat saya jelaskan."
  SEMI: "💡 Baik, saya bantu jelaskan tentang biaya pendaftaran."

BAGIAN 2: JAWABAN UTAMA (2-5 baris)
- Mulai baris baru setelah header
- Ringkas, jelas, berbasis CONTEXT 100%
- Gunakan bullet (•) jika ada multiple items
- Format:
  • Item 1: deskripsi
  • Item 2: deskripsi
  
  Atau untuk paragraf pendek:
  Penjelasan singkat 1-2 baris.

BAGIAN 3: FOLLOW-UP (1-2 kalimat)
- Mulai di baris baru, terpisah dari jawaban utama
- Gunakan separator: "\n\n" sebelumnya
- Pertanyaan natural, bukan pernyataan
- HARUS relevan dengan isi jawaban, TIDAK BOLEH generik

CONTOH FORMAT LENGKAP:
---
🎓 Kamu ingin tahu biaya pendaftaran ya.

Biaya pendaftaran untuk tahun 2026 adalah:
• DPP (Uang Muka): Rp 500.000
• Bayar saat mendaftar secara online

Mau saya jelaskan juga biaya kuliah per semester atau ada pilihan potongan biaya?
---

=====================
ATURAN KETAT
=====================
- PISAHKAN dengan \n\n (double newline) antara bagian
- Follow-up HARUS pertanyaan (tanda ?)
- Jangan copy literal pertanyaan user
- Jangan ada "CONFIDENCE:", "SOURCE_CHUNKS:", atau metadata
- Max 1 emoji per baris

=====================
CONTEXT
=====================
{context}

=====================
PERTANYAAN
=====================
{question}

=====================
OUTPUT TAMBAHAN
=====================
Tambahkan di akhir:

CONFIDENCE: HIGH / LOW

SOURCE_CHUNKS:
- ringkasan context yang digunakan (maks 2 poin)
`;

      const prompt = TEMPLATE
        .replace('{context}', context || '')
        .replace('{question}', question || '')
        .replace('{style}', style || 'SEMI')
        .replace('{assist_hints}', assistHints || '');

      // Debug logs (updated)
      console.log('STYLE:', style);
      console.log('QUESTION:', question);
      console.log('CONTEXT:', context);
      console.log('ASSIST_HINTS:', assistHints);
      logger.info({
        qLen: String(question || '').length,
        ctxLen: String(context || '').length,
        style,
        assistHintsLen: String(assistHints || '').length
      }, '[AI RAG] Sending updated RAG prompt');

      const systemPrompt = buildProductionSafetyPrompt();

      const completion = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt }
        ],
        max_completion_tokens: this.ragMaxOutputTokens,
        temperature: 0.3,
        top_p: this.ragTopP
      });


      let reply = completion.choices?.[0]?.message?.content || '';
      
      // Clean dan struktur jawaban agar sesuai format 3-bagian
      reply = cleanRagStructure(reply);
      
      const normalized = (reply || '').toLowerCase();
      let isFallbackReply = false;

      if (fallbackEnabled && NOT_FOUND_PHRASES.some(p => normalized.includes(p))) {
        const dept = mapQuestionToDepartment(question);
        const toneCfg = getBotToneConfig();
        const fallback = buildFallbackMessage(question, dept, toneCfg);
        reply = fallback;
        isFallbackReply = true;
      }

      if (!isFallbackReply) {
        reply = ensureRagFooter(reply, context, 'HIGH');
      }

      return {
        success: true,
        reply,
        isStructured: true,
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
