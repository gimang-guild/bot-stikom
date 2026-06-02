// WhatsApp conversational reply formatter
// Responsible for wrapping raw answers into the unified WA personality
// without changing deterministic numeric content when requested.

function mapProgramAlias(question) {
  if (!question) return null;
  const q = String(question).toLowerCase();
  if (/\bsi\b|sistem informasi/.test(q)) return 'Sistem Informasi';
  if (/\bti\b|teknologi informasi/.test(q)) return 'Teknologi Informasi';
  if (/\bbd\b|bisnis digital/.test(q)) return 'Bisnis Digital';
  if (/\bsk\b|sistem komputer/.test(q)) return 'Sistem Komputer';
  return null;
}

function extractGelombang(question) {
  if (!question) return null;
  const m = String(question).match(/gelombang\s*[:\-\s]*([ivx0-9]+)/i);
  if (m && m[1]) return m[1].toUpperCase();
  const m2 = String(question).match(/\b(gel\.|gbg|gbg)\s*([ivx0-9]+)/i);
  if (m2 && m2[2]) return m2[2].toUpperCase();
  return null;
}

function chooseGreeting(question) {
  const q = String(question).trim().toLowerCase();
  if (/^hallo|^halo|^hi|^hai/.test(q)) return 'Halo.';
  return '';
}

function sanitizeMainAnswerForWrapping(text) {
  if (!text) return '';
  // Trim but preserve internal spacing/line breaks
  return String(text).replace(/\r\n/g, '\n').trim();
}


function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatSuggestionSection(suggestions) {
  if (!suggestions) {
    return [
      'Kalau kakak mau, saya juga bisa bantu:',
      '- simulasi cicilan',
      '- cek beasiswa',
      '- bandingkan dengan prodi lain',
      '- cek jadwal pendaftaran'
    ].join('\n');
  }

  if (Array.isArray(suggestions)) {
    return suggestions.join('\n');
  }

  return String(suggestions || '').trim();
}

function inferAssumptionLine(userQuery) {
  const text = String(userQuery || '').trim();
  if (!text) return 'Asumsi: kakak ingin mengetahui biaya terkait pertanyaan ini.';

  const programMatch = text.match(/(?:program studi|prodi|jurusan)\s+([A-Za-z0-9\s]+)/i);
  const waveMatch = text.match(/(?:gelombang|wave|gbg)\s*([IVX0-9]+[A-D]?)/i);
  const program = programMatch ? String(programMatch[1] || '').trim() : null;
  const gelombang = waveMatch ? String(waveMatch[1] || '').trim() : null;

  if (program && gelombang) {
    return `Asumsi: kakak ingin mengetahui biaya untuk program studi ${program} gelombang ${gelombang}.`;
  }
  if (program) {
    return `Asumsi: kakak ingin mengetahui biaya untuk program studi ${program}.`;
  }
  if (gelombang) {
    return `Asumsi: kakak ingin mengetahui biaya untuk gelombang ${gelombang}.`;
  }

  return 'Asumsi: kakak ingin mengetahui biaya terkait pertanyaan ini.';
}

function inferConclusion(mainAnswer) {
  const text = String(mainAnswer || '');
  const totalMatch = text.match(/\btotal\s*:?\s*rp\s*([0-9.,]+)/i);
  if (!totalMatch || !totalMatch[1]) return '';

  const rawAmount = totalMatch[1].replace(/\./g, '').replace(/,/g, '.');
  const parsed = Number(rawAmount);
  if (!Number.isFinite(parsed) || parsed <= 0) return '';

  return `Jadi estimasi awal masuknya sekitar Rp ${parsed.toLocaleString('id-ID')} ya kak.`;
}

function buildWhatsappConversationalReply({
  rawMainAnswer,
  userQuery,
  responseMode = 'conversational',
  greeting = 'Baik kak, saya bantu cek ya.',
  assumption,
  suggestions,
  preserveExactAnswer = false,
  includeMeta = false
} = {}) {
  const mainAnswer = String(rawMainAnswer || '').trim();
  if (!mainAnswer) return '';

  const mode = String(responseMode || 'conversational').toLowerCase();
  if (mode === 'deterministic' || preserveExactAnswer) {
    return mainAnswer;
  }

  if (!includeMeta) {
    return normalizeWhitespace(mainAnswer);
  }

  const finalAssumption = assumption || inferAssumptionLine(userQuery);
  const finalSuggestion = formatSuggestionSection(suggestions);
  const conclusion = inferConclusion(mainAnswer);

  const parts = [
    String(greeting || '').trim(),
    finalAssumption,
    mainAnswer
  ];

  if (conclusion) {
    parts.push(conclusion);
  }

  if (finalSuggestion) {
    parts.push(finalSuggestion);
  }

  return normalizeWhitespace(parts.filter(Boolean).join('\n\n'));
}

module.exports = {
  buildWhatsappConversationalReply
};
