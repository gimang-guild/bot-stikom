const { buildWhatsappConversationalReply, buildHumanizedWhatsappReply, detectIntentFromAnswer } = require('../src/utils/whatsappFormatter');

describe('WhatsApp reply formatter', () => {
  test('formats raw answer text naturally without fixed template headers', () => {
    const result = buildWhatsappConversationalReply({
      rawMainAnswer: 'Teknologi Informasi adalah program studi yang mempelajari sistem informasi dan teknologi jaringan. Biaya pendaftaran adalah Rp 500.000.',
      userQuery: 'Apa itu TI dan berapa biayanya?',
      includeMeta: true
    });

    expect(result).toContain('Biaya pendaftaran adalah Rp 500.000.');
    expect(result).not.toContain('Topik:');
    expect(result).not.toContain('Jawaban:');
    expect(result).not.toContain('Kesimpulan:');
    expect(result).not.toContain('Baik kak');
    expect(result).not.toContain('Saya memahami');
  });

  test('classifies fee+prodi queries as biaya intent', () => {
    expect(detectIntentFromAnswer('', 'berapa biaya prodi TI gelombang 3A')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'berapa biaya prodi Sistem Informasi gelombang 3A')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya program studi TI')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya jurusan Sistem Informasi')).toBe('biaya');
  });

  test('builds humanized header from answer program when query mentions a different alias', () => {
    const result = buildHumanizedWhatsappReply({
      mainAnswer: 'Program Studi Bisnis Digital memiliki kurikulum data yang relevan dan biaya kuliahnya terjangkau.',
      userQuery: 'Berapa biaya TI?',
      intent: 'biaya'
    });

    expect(result).toContain('Program Studi Bisnis Digital');
    expect(result).not.toContain('Program Studi Teknologi Informasi');
  });

  test('does not wrap empty answer text', () => {
    const result = buildWhatsappConversationalReply({ rawMainAnswer: '', userQuery: 'Apa itu TI?' });
    expect(result).toBe('');
  });

  test('formats explanation queries naturally without fixed headers or automatic conclusions', () => {
    const cases = [
      {
        query: 'Apa itu TI?',
        answer: 'Teknologi Informasi adalah program studi yang mempelajari sistem informasi, pengembangan perangkat lunak, dan jaringan komputer.'
      },
      {
        query: 'Apa yang dipelajari di TI?',
        answer: 'TI mempelajari pemrograman, basis data, jaringan, keamanan siber, dan analisis data.'
      },
      {
        query: 'Prospek kerja TI?',
        answer: 'Lulusan TI bisa bekerja sebagai software developer, data analyst, network engineer, atau cybersecurity specialist.'
      }
    ];

    cases.forEach(({ query, answer }) => {
      const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: query, includeMeta: true });
      expect(result).toBe(answer);
      expect(result).not.toContain('Topik:');
      expect(result).not.toContain('Jawaban:');
      expect(result).not.toContain('Kesimpulan:');
      expect(result).not.toContain('Baik kak');
      expect(result).not.toContain('Saya memahami');
    });
  });

  test('does not append default related information for special information queries', () => {
    const answer = 'Biaya kuliah TI sekitar Rp 6.500.000 per semester dengan beberapa opsi beasiswa tersedia.';
    const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: 'Biaya kuliah TI?', includeMeta: true });

    expect(result).toContain('Biaya kuliah TI sekitar Rp 6.500.000 per semester dengan beberapa opsi beasiswa tersedia.');
    expect(result).not.toContain('Topik:');
    expect(result).not.toContain('Kesimpulan:');
    expect(result).not.toContain('Informasi Terkait:');
    expect(result).not.toContain('Baik kak');
    expect(result).not.toContain('Saya memahami');
  });

  test('preserves raw follow-up prompts when answer already contains them', () => {
    const answer = 'Program studi Teknologi Informasi adalah bidang yang mempelajari sistem informasi dan teknologi jaringan.\n\nRekomendasi pertanyaan berikutnya:\n* Apa beda TI dan SI?\n* Mau info biaya kuliah?';
    const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: 'Apa itu TI?', includeMeta: true });
    expect(result).toContain('Rekomendasi pertanyaan berikutnya:');
    expect(result).toContain('- Apa beda TI dan SI?');
    expect(result).toContain('- Mau info biaya kuliah?');
    expect(result).not.toContain('Informasi Terkait:');
  });

  test('returns raw list-only text for program overview queries', () => {
    const answer = 'Program Studi yang tersedia:\n- Teknologi Informasi\n- Sistem Informasi\n- Manajemen Informatika\n- Sistem Komputer';
    const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: 'Program studi apa saja di kampus?', includeMeta: true });

    expect(result).toContain('- Teknologi Informasi');
    expect(result).toContain('- Sistem Informasi');
    expect(result).toContain('- Manajemen Informatika');
    expect(result).toContain('- Sistem Komputer');
    expect(result).not.toContain('Topik:');
    expect(result).not.toContain('Jawaban:');
    expect(result).not.toContain('Kesimpulan:');
    expect(result).not.toContain('Informasi Terkait:');
  });

  test('handles mixed program overview and follow-up explanation without forcing list-only formatting', () => {
    const answer = 'Program Studi yang tersedia:\n- Teknologi Informasi\n- Sistem Informasi\n- Manajemen Informatika\n\nProgram studi tersebut unggul pada kurikulum praktikum dan kolaborasi industri.';
    const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: 'Program studi apa saja dan apa kelebihannya?', includeMeta: true });

    expect(result).toContain('- Teknologi Informasi');
    expect(result).toContain('- Sistem Informasi');
    expect(result).toContain('- Manajemen Informatika');
    expect(result).toContain('Program Studi yang tersedia:');
    expect(result).toContain('Program studi tersebut unggul pada kurikulum praktikum dan kolaborasi industri.');
    expect(result).not.toContain('Topik:');
    expect(result).not.toContain('Jawaban:');
    expect(result).not.toContain('Kesimpulan:');
  });

  test('returns greeting text unchanged for pure greeting queries', () => {
    const answer = 'Halo kak, selamat pagi! Ada yang bisa saya bantu?';
    const result = buildWhatsappConversationalReply({ rawMainAnswer: answer, userQuery: 'Halo kak', includeMeta: true });

    expect(result).toBe(answer);
    expect(result).not.toContain('Kesimpulan:');
    expect(result).not.toContain('Informasi terkait yang mungkin membantu:');
  });

  // BUG 1 Regression Tests: Program alias consistency
  test('BUG 1: resolves TI to Teknologi Informasi consistently', () => {
    expect(detectIntentFromAnswer('Program Studi Teknologi Informasi', 'Berapa biaya TI?')).toBe('biaya');
    const { mapProgramAlias } = require('../src/utils/whatsappFormatter.js');
    expect(mapProgramAlias('Berapa biaya TI?')).toBe('Teknologi Informasi');
    expect(mapProgramAlias('Berapa biaya TI?')).not.toBe('Manajemen Informatika');
  });

  test('BUG 1: classifies fee queries with TI, SI, SK consistently', () => {
    expect(detectIntentFromAnswer('', 'biaya TI')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya teknologi informasi')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya SI')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya sistem informasi')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya SK')).toBe('biaya');
    expect(detectIntentFromAnswer('', 'biaya sistem komputer')).toBe('biaya');
  });

  test('BUG 1: detailed - fee response for TI should contain Teknologi Informasi header and consistent program', () => {
    const answer = 'Baik, kak. Terimakasih atas pertanyaannya.\n\nUntuk program studi Teknologi Informasi, rincian biaya sebagai berikut:\n\nPendaftaran:\n* Biaya pendaftaran: Rp 500.000';
    const result = buildHumanizedWhatsappReply({
      mainAnswer: answer,
      userQuery: 'Berapa biaya TI?',
      intent: 'biaya'
    });
    // Header should mention Teknologi Informasi, not switch to Manajemen Informatika
    expect(result).toMatch(/Teknologi Informasi|TI/i);
    expect(result).not.toContain('Manajemen Informatika');
  });

  // BUG 2 Regression Tests: Beasiswa detail handling
  test('BUG 2: detects specific scholarship queries', () => {
    expect(detectIntentFromAnswer('', 'Apa itu beasiswa KIP?')).toBe('beasiswa');
    expect(detectIntentFromAnswer('', 'Apa itu beasiswa 1K1S?')).toBe('beasiswa');
    expect(detectIntentFromAnswer('', 'Apa itu beasiswa Prestasi?')).toBe('beasiswa');
    expect(detectIntentFromAnswer('', 'Apa itu beasiswa Yayasan?')).toBe('beasiswa');
  });

  // BUG 3 Regression Tests: Career guidance intent
  test('BUG 3: detects career guidance intent for coding/programming', () => {
    expect(detectIntentFromAnswer('', 'Saya suka coding cocok jurusan apa?')).toBe('program_studi');
    expect(detectIntentFromAnswer('', 'Ingin jadi programmer cocok jurusan apa?')).toBe('program_studi');
    expect(detectIntentFromAnswer('', 'Saya tertarik jadi software engineer')).toBe('program_studi');
  });

  test('BUG 3: detects intent for data analyst recommendation', () => {
    expect(detectIntentFromAnswer('', 'Kalau mau jadi Data Analyst cocok jurusan apa?')).not.toBe('beasiswa');
  });

  test('BUG 3: detects intent for other career interests', () => {
    expect(detectIntentFromAnswer('', 'Saya tertarik cyber security')).not.toBe('beasiswa');
    expect(detectIntentFromAnswer('', 'Saya mau jadi UI/UX designer')).not.toBe('beasiswa');
    expect(detectIntentFromAnswer('', 'Ingin jadi AI engineer')).not.toBe('beasiswa');
  });

  test('BUG 3: classifies comparison queries as perbandingan_prodi instead of akreditasi', () => {
    const answer = 'Perbandingan singkat: Bisnis Digital vs Sistem Komputer\n\n- Bisnis Digital: Fokus pada strategi bisnis digital.\n- Sistem Komputer: Fokus pada arsitektur dan perangkat keras.\n\nMau perbandingan lebih mendetail (kurikulum / akreditasi / biaya / prospek kerja)?';
    expect(detectIntentFromAnswer(answer, 'Bisnis Digital atau Sistem Komputer mana lebih baik?')).toBe('perbandingan_prodi');
    const result = buildHumanizedWhatsappReply({
      mainAnswer: answer,
      userQuery: 'Bisnis Digital atau Sistem Komputer mana lebih baik?'
    });
    expect(result).toContain('Perbandingan singkat: Bisnis Digital vs Sistem Komputer');
    expect(result).not.toContain('akreditasi program studi');
  });

  // BUG 4 Regression Tests: Non-STIKOM program filtering
  test('BUG 4: filters non-STIKOM programs from recommendations', () => {
    const result = buildHumanizedWhatsappReply({
      mainAnswer: 'Untuk karir data analyst, Teknik Informatika atau Sistem Informasi bisa cocok.',
      userQuery: 'Mau jadi data analyst cocok jurusan apa?',
      intent: 'program_studi'
    });
    // Should not contain non-STIKOM program
    expect(result).not.toContain('Teknik Informatika');
  });

  // BUG 5 Regression Tests: No-data response
  test('BUG 5: provides honest no-data response when content is empty', () => {
    const result = buildHumanizedWhatsappReply({
      mainAnswer: '',
      userQuery: 'Informasi detail beasiswa XYZ?',
      intent: 'beasiswa'
    });
    expect(result.length > 0).toBe(true);
    expect(result).toMatch(/belum menemukan|mohon maaf|tidak ada|saat ini/i);
  });
});

