const { chunkText, cleanAnswerLanguage, query, normalizeProgramLabel, normalizeWaveLabel, tryStructuredExactCostAnswer, extractAcademicIntent, extractStructuredEntities, filterRelevantChunks, validateAcademicProgramContexts } = require('../src/engine/ragEngine');
const fs = require('fs');
const path = require('path');

const { tryStructuredProgramRecommendationAnswer } = require('../src/engine/ragEngine');

describe('ragEngine helpers', () => {
  test('chunkText respects size and overlap', () => {
    const text = 'A'.repeat(3000);
    const chunks = chunkText(text, 1000, 200);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].length).toBeLessThanOrEqual(1000);
  });

  test('cleanAnswerLanguage removes confusing phrases', () => {
    const answer = 'Informasi ini sesuai tabel di dokumen dan di konteks.';
    const cleaned = cleanAnswerLanguage(answer);
    expect(cleaned).not.toMatch(/di tabel/i);
    expect(cleaned).not.toMatch(/di konteks/i);
  });

  test('formatRagAnswer does not insert explicit Follow-up label', () => {
    const { formatRagAnswer } = require('../src/engine/ragEngine');
    const result = formatRagAnswer('Biaya pendaftaran: Rp 500.000.', 'rag-test', 'HIGH', 'Berapa biaya pendaftaran?');
    expect(result).not.toContain('Assistant:');
    expect(result).not.toContain('Follow-up:');
    expect(result).not.toMatch(/CONFIDENCE:\s*(HIGH|LOW)/i);
    expect(result).not.toMatch(/SOURCE_CHUNKS:/i);
    expect(result).toContain('Mau saya jelaskan komponen biaya lain atau opsi potongan yang relevan?');
  });

  test('formatRagAnswer uses context-specific follow-up for scholarship answers', () => {
    const { formatRagAnswer } = require('../src/engine/ragEngine');
    const result = formatRagAnswer('Ada beberapa jenis beasiswa/potongan yang tersedia.', 'rag-test', 'HIGH', 'Apa saja beasiswa yang tersedia?');
    expect(result).not.toContain('Assistant:');
    expect(result).toContain('Perlu saya cek opsi beasiswa atau potongan biaya yang relevan?');
  });

  test('validateFinalAnswer rejects medium confidence numeric answers', () => {
    const { validateFinalAnswer } = require('../src/engine/ragEngine');
    const validation = validateFinalAnswer('Biaya pendaftaran Rp 750.000.', {
      source: 'rag-inference-medium',
      confidenceTier: 'MEDIUM',
      contexts: [{ chunk: 'Biaya pendaftaran: Rp 750.000', filename: 'RINCIAN_BIAYA.pdf' }]
    }, 'berapa biaya pendaftaran?');
    expect(validation.valid).toBe(false);
    expect(validation.reason).toBe('medium_with_numeric');
  });

  test('validateNumericGrounding accepts explicit numeric values from official documents', () => {
    const { validateNumericGrounding } = require('../src/engine/ragEngine');
    const validation = validateNumericGrounding('Rp 1.500.000', [
      {
        chunk: 'Biaya pendaftaran: Rp 1.500.000',
        filename: 'RINCIAN_BIAYA.pdf',
        ocrQualityScore: 0.95
      }
    ]);
    expect(validation.valid).toBe(true);
  });

  test('validateNumericGrounding accepts official documents via sourceFile when filename is missing', () => {
    const { validateNumericGrounding } = require('../src/engine/ragEngine');
    const validation = validateNumericGrounding('Rp 1.500.000', [
      {
        chunk: 'Biaya pendaftaran: Rp 1.500.000',
        sourceFile: 'RINCIAN_BIAYA.pdf',
        ocrQualityScore: 0.95
      }
    ]);
    expect(validation.valid).toBe(true);
  });

  test('validateNumericGrounding accepts explicit numeric evidence from a single chunk without OCR quality metadata', () => {
    const { validateNumericGrounding } = require('../src/engine/ragEngine');
    const validation = validateNumericGrounding('Rp 1.500.000', [
      {
        chunk: 'Program Studi Teknologi Informasi TA 2025/2026 Gelombang 2C\nPendaftaran: Rp 1.500.000\nDana Pendidikan Pokok (DPP): Rp 11.000.000',
        filename: 'ti_gelombang_2c.pdf'
      }
    ]);
    expect(validation.valid).toBe(true);
  });

  test('normalizeProgramLabel derives canonical alias from full program name and program abbreviation in context', () => {
    expect(normalizeProgramLabel('Teknologi Rekayasa Perangkat Lunak')).toBe('TRPL');
    expect(normalizeProgramLabel('Program Studi Sistem Informasi')).toBe('SI');
    expect(normalizeProgramLabel('program studi informasi')).toBe('SI');
    expect(normalizeProgramLabel('Program Studi Penyelenggara RPL')).toBe('RPL');
    expect(normalizeProgramLabel('TI belajar apa saja')).toBe('TI');
    expect(normalizeProgramLabel('SI belajar apa saja')).toBe('SI');
    expect(normalizeProgramLabel('MI belajar apa saja')).toBe('MI');
    expect(normalizeProgramLabel('SK belajar apa saja')).toBe('SK');
    expect(normalizeProgramLabel('BD belajar apa saja')).toBe('BD');
    expect(normalizeProgramLabel('apa itu s.kom')).toBe('SK');
    expect(normalizeProgramLabel('apa itu s.k.')).toBe('SK');
    expect(normalizeProgramLabel('Program Studi: Teknologi Informasi dan pengakuan SKS')).toBe('TI');
    expect(normalizeProgramLabel('pengakuan SKS')).toBeNull();
  });

  test('extractStructuredEntities preserves TI when the prompt contains pengakuan SKS', () => {
    const prompt = `Program Studi: Teknologi Informasi\nUser meminta perhitungan total pembayaran untuk mendaftar/biaya awal masuk.\nTugas:\n1) Jika dokumen mencantumkan TOTAL (mis. total biaya awal masuk/total pembayaran), sebutkan totalnya.\n2) Jika tidak ada total, jumlahkan komponen yang tertulis (contoh: biaya pendaftaran + DPP + biaya semester awal/komponen awal masuk) dan tampilkan perhitungannya.\n3) Jika total bergantung skenario (gelombang/potongan, pengakuan SKS, cuti, tesis, atau pilihan pembayaran/cicilan), ajukan maksimal 1 pertanyaan klarifikasi untuk menentukan skenario.\n\nPertanyaan user: Berapa biaya masuk TI?`;
    const entities = extractStructuredEntities(prompt);
    expect(entities.program).toBe('TI');
    expect(entities.programLabel).toBe('TEKNOLOGI_INFORMASI');
  });

  test('extractStructuredEntities recognizes program abbreviations and canonical program labels', () => {
    const entities = extractStructuredEntities('TI belajar apa saja');
    expect(entities.program).toBe('TI');
    expect(entities.programLabel).toBe('TEKNOLOGI_INFORMASI');
  });

  test('extractStructuredEntities recognizes S.Kom program alias for Sistem Komputer', () => {
    let entities = extractStructuredEntities('apa itu s.kom');
    expect(entities.program).toBe('SK');
    expect(entities.programLabel).toBe('SISTEM_KOMPUTER');
    entities = extractStructuredEntities('apa itu s.k.');
    expect(entities.program).toBe('SK');
    expect(entities.programLabel).toBe('SISTEM_KOMPUTER');
  });

  test('extractAcademicIntent recognizes academic program sub-intents', () => {
    expect(extractAcademicIntent('Apa itu Teknologi Informasi?')).toBe('DEFINISI_PRODI');
    expect(extractAcademicIntent('TI belajar apa saja?')).toBe('MATA_KULIAH');
    expect(extractAcademicIntent('Apa yang dipelajari di TI?')).toBe('MATA_KULIAH');
    expect(extractAcademicIntent('Materi perkuliahan BD apa?')).toBe('MATA_KULIAH');
    expect(extractAcademicIntent('Bagaimana prospek kerja TI?')).toBe('PROSPEK_KERJA');
    expect(extractAcademicIntent('Berapa biaya prodi TI?')).toBe('BIAYA');
    expect(extractAcademicIntent('Akreditasi BD bagaimana?')).toBe('AKREDITASI');
  });

  test('regression: fee intent wins when prodi and gelombang present', () => {
    expect(extractAcademicIntent('Berapa biaya prodi TI gelombang 3A?')).toBe('BIAYA');
    expect(extractAcademicIntent('Berapa biaya prodi Sistem Informasi gelombang 3A?')).toBe('BIAYA');
  });

  test('filterRelevantChunks removes off-topic academic chunks for program definition queries', () => {
    const queryEntities = { intent: 'ACADEMIC_PROGRAM', academicIntent: 'DEFINISI_PRODI', program: 'TI' };
    const scored = [
      {
        item: {
          chunk: 'Program Studi Teknologi Informasi adalah program yang mempelajari sistem informasi dan teknologi jaringan.',
          filename: 'TI_profile.pdf',
          category: 'PROGRAM_STUDI',
          chunkType: 'GENERAL',
          excludeFromSearch: false,
          retrievalWeight: 1
        },
        score: 0.92
      },
      {
        item: {
          chunk: 'Biaya pendaftaran TI Rp 600.000 untuk calon mahasiswa baru.',
          filename: 'TI_biaya.pdf',
          category: 'BIAYA',
          chunkType: 'GENERAL',
          excludeFromSearch: false,
          retrievalWeight: 1
        },
        score: 0.89
      },
      {
        item: {
          chunk: 'MOU kerja sama TI dengan mitra industri dan lembaga.',
          filename: 'TI_mou.pdf',
          category: 'SK',
          chunkType: 'GENERAL',
          excludeFromSearch: false,
          retrievalWeight: 1
        },
        score: 0.85
      }
    ];

    const filtered = filterRelevantChunks('Apa itu TI?', scored, queryEntities);
    expect(filtered.length).toBe(1);
    expect(filtered[0].item.category).toBe('PROGRAM_STUDI');
  });

  test('validateAcademicProgramContexts rejects irrelevant academic contexts', () => {
    const queryEntities = { intent: 'ACADEMIC_PROGRAM', academicIntent: 'DEFINISI_PRODI', program: 'TI' };
    const topScored = [
      {
        item: {
          chunk: 'Biaya pendaftaran TI Rp 600.000 untuk calon mahasiswa baru.',
          filename: 'TI_biaya.pdf',
          category: 'BIAYA'
        }
      }
    ];
    expect(validateAcademicProgramContexts('Apa itu TI?', topScored, queryEntities)).toBe(false);
  });

  test('tokenizeForRelevanceGuard preserves short program aliases like BD and SI', () => {
    const { tokenizeForRelevanceGuard } = require('../src/engine/ragEngine');
    const tokens = tokenizeForRelevanceGuard('apa itu BD');
    expect(tokens).toContain('bd');
    expect(tokens).not.toContain('apa');
    expect(tokens).not.toContain('itu');
  });

  test('normalizeWaveLabel normalizes wave variants to compact canonical forms', () => {
    expect(normalizeWaveLabel('gelombang 2c')).toBe('2C');
    expect(normalizeWaveLabel('Gelombang IV A')).toBe('4A');
    expect(normalizeWaveLabel('gelombang khusus')).toBe('KHUSUS');
  });

  test('tryStructuredExactCostAnswer merges global wave 1 discounts into SK 1A cost output', () => {
    const queryEntities = { intent: 'COST', program: 'SK', wave: '1A', waveGroup: '1', academicYear: '2025', campus: 'BALI' };
    const chunks = [
      {
        chunk: 'PROGRAM STUDI SISTEM KOMPUTER TA 2025/2026 Gelombang 1A\nPendaftaran 500.000\nDana Pendidikan Pokok (DPP) 11.000.000',
        filename: 'PMB_2025_SK.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      },
      {
        chunk: 'Potongan Biaya Pendaftaran: Rp 200.000, Jika Mendaftar pada Gelombang 1\nPotongan DPP: Rp 1.000.000, Gelombang 1',
        filename: 'PMB_2025_GLOBAL_DISCOUNT.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya prodi sk gelombang 1A?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.answer).toContain('Program Studi:');
    expect(result.answer).toContain('Gelombang: 1A');
    expect(result.answer).toContain('Potongan Pendaftaran Gelombang 1');
    expect(result.answer).toContain('Rp 200.000');
  });

  test('query returns enrollment discount output with requested wave formatting for 1A', async () => {
    const res = await query('biaya prodi si gelombang 1A?');
    expect(res && res.success).toBe(true);
    expect(String(res.answer || '')).toMatch(/Gelombang\s*1A/i);
    expect(String(res.answer || '')).toMatch(/Rp\s*250\.000/i);
  });

  test('tryStructuredExactCostAnswer repairs OCR noise in numeric fee values', () => {
    const queryEntities = { intent: 'COST', program: 'SK', wave: '1A', waveGroup: '1', academicYear: '2025', campus: 'BALI' };
    const chunks = [
      {
        chunk: 'PROGRAM STUDI SISTEM KOMPUTER TA 2025/2026 Gelombang 1A\nPendaftaran Rp. l.OOO.OOO Pada Saat Daftar',
        filename: 'PMB_2025_SK.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya pendaftaran prodi sk gelombang 1A?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.answer).toContain('Rp 1.000.000');
  });

  test('tryStructuredExactCostAnswer prioritizes latest academic year when year not specified', () => {
    const queryEntities = { intent: 'COST', program: 'TI', wave: '2C', waveGroup: '2' };
    const chunks = [
      {
        chunk: 'PROGRAM STUDI TEKNOLOGI INFORMASI TA 2024/2025 Gelombang 2C\nPendaftaran 600.000\nDana Pendidikan Pokok (DPP) 10.500.000',
        filename: 'PMB_2024_TI.pdf',
        updatedAt: '2024-10-01T00:00:00.000Z',
        source: 'upload',
        embedding: Array(64).fill(0)
      },
      {
        chunk: 'PROGRAM STUDI TEKNOLOGI INFORMASI TA 2025/2026 Gelombang 2C\nPendaftaran 650.000\nDana Pendidikan Pokok (DPP) 11.000.000',
        filename: 'PMB_2025_TI.pdf',
        updatedAt: '2025-10-01T00:00:00.000Z',
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya prodi ti gelombang 2C?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.answer).toContain('2025');
    expect(result.answer).toContain('Rp 11.000.000');
  });

  test('tryStructuredExactCostAnswer uses full fee formatter when fee data exists in a single chunk without OCR quality metadata', () => {
    const queryEntities = { intent: 'COST', program: 'TI', wave: '2C', waveGroup: '2', academicYear: '2025' };
    const chunks = [
      {
        chunk: 'PROGRAM STUDI TEKNOLOGI INFORMASI TA 2025/2026 Gelombang 2C\nPendaftaran Rp 650.000\nDana Pendidikan Pokok (DPP) Rp 11.000.000\nJas almamater dan topi\nKaos, tas, GMTI',
        filename: 'ti_2c_biaya_detail.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya prodi ti gelombang 2C?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.source).toBe('rag-fee-structured');
    expect(result.answer).toContain('Biaya Pendaftaran');
    expect(result.answer).toContain('DPP:');
  });

  test('tryStructuredExactCostAnswer rejects inconsistent exact cost queries without reliable fee evidence', () => {
    const queryEntities = { intent: 'COST', program: 'TI', wave: '2C', waveGroup: '2', academicYear: '2025' };
    const chunks = [
      {
        chunk: 'Potongan Biaya Pendaftaran: Rp 300.000, Gelombang 3',
        filename: 'PMB_2025_TI_DISCOUNT_WRONG_WAVE.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya prodi ti gelombang 2C?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.answer).toContain('Data biaya tidak dapat dipastikan');
  });

  test('tryStructuredExactCostAnswer rejects explicit exact match cost query when no matching chunk exists', () => {
    const queryEntities = { intent: 'COST', program: 'SI', wave: '2A' };
    const result = tryStructuredExactCostAnswer(
      'berapa biaya pendaftaran prodi si gelombang 2A?',
      queryEntities,
      [
        {
          chunk: 'Biaya pendaftaran Sistem Komputer Gelombang 2A: Rp 500.000',
          program: 'SK',
          wave: '2A',
          embedding: Array(64).fill(0)
        }
      ],
      3,
      Array(64).fill(0)
    );
    expect(result).toBeTruthy();
    expect(result.source).toBe('rag-answer-rejected');
    expect(String(result.answer || '').toLowerCase()).toMatch(/tidak ditemukan/);
  });

  test('tryStructuredExactCostAnswer does not fall back to different wave for explicit suffix wave', () => {
    const queryEntities = { intent: 'COST', program: 'SI', wave: '1C', waveGroup: '1' };
    const chunks = [
      {
        chunk: 'PROGRAM STUDI SISTEM INFORMASI TA 2025/2026 Gelombang Khusus\nPendaftaran 500.000\nDana Pendidikan Pokok (DPP) 14.000.000',
        filename: 'PMB_2025_SI.pdf',
        updatedAt: new Date().toISOString(),
        source: 'upload',
        embedding: Array(64).fill(0)
      }
    ];
    const result = tryStructuredExactCostAnswer('berapa biaya prodi si gelombang 1C?', queryEntities, chunks, 3, Array(64).fill(0));
    expect(result).toBeTruthy();
    expect(result.source).toBe('rag-answer-rejected');
    expect(String(result.answer || '').toLowerCase()).toMatch(/tidak ditemukan|tidak dapat dipastikan/);
  });

  test('validateFinalAnswer rejects high confidence numeric without explicit source evidence', () => {
    const { validateFinalAnswer } = require('../src/engine/ragEngine');
    const validation = validateFinalAnswer('Rp 1.500.000', {
      source: 'ai',
      confidenceTier: 'HIGH',
      contexts: [{ chunk: 'Data biaya tidak tersedia di dokumen ini.', filename: 'README.txt' }]
    }, 'berapa biaya pendaftaran?');
    expect(validation.valid).toBe(false);
    expect(validation.reason).toBe('numeric_not_grounded');
  });

  test('isSafeForInference blocks numeric/temporal inference questions', () => {
    const { isSafeForInference } = require('../src/engine/ragEngine');
    expect(isSafeForInference('berapa biaya pendaftaran?', null, 'MEDIUM')).toBe(false);
    expect(isSafeForInference('kapan deadline pendaftaran?', null, 'MEDIUM')).toBe(false);
  });

  test('program recommendation heuristic does not trigger on curriculum detail questions', async () => {
    const result = await tryStructuredProgramRecommendationAnswer('Program Studi: Sistem Informasi\nDi Sistem Informasi belajar apa saja?', []);
    expect(result).toBeNull();
  });
});

describe('ragEngine schedule overview guard', () => {
  const prevEnv = { ...process.env };

  beforeAll(() => {
    // Keep tests deterministic and avoid depending on embedding similarity thresholds.
    process.env.RAG_MIN_SCORE = '0';
    delete process.env.OPENAI_API_KEY;
  });

  afterAll(() => {
    process.env = prevEnv;
  });

  test('accreditation question for BD is answered from index text (deterministic)', async () => {
    const indexPath = path.join(__dirname, '..', 'src', 'data', 'rag_index.json');
    const before = fs.readFileSync(indexPath, 'utf-8');

    try {
      const list = JSON.parse(before || '[]');
      list.push({
        id: 'test-accred-1',
        trainingId: 'test-training-accred',
        chunk: 'SERTIFIKAT AKREDITASI PROGRAM STUDI BISNIS DIGITAL (BD) — TERAKREDITASI BAIK SEKALI. SK No: 0123/BAN-PT/AK/S/2024. Masa berlaku 05 Okt 2022 s/d 05 Okt 2027.',
        embedding: Array(64).fill(0),
        source: 'upload',
        createdAt: new Date().toISOString(),
      });
      fs.writeFileSync(indexPath, JSON.stringify(list, null, 2));

      const contextual = [
        'Pertanyaan sebelumnya dari user: "berapa biaya pendaftaran?"',
        'Balasan terakhir dari bot: "Biaya pendaftaran Rp 500.000"',
        'Balasan user saat ini: "akred bd apaa kak??"',
        'Tolong jawab lanjutan secara spesifik berdasarkan konteks di atas.'
      ].join('\n');

      const res = await query(contextual);
      expect(res && res.success).toBe(true);
      expect(res.source).toBe('rag-accreditation');
      const ans = String(res.answer || '');
      expect(ans).toMatch(/Bisnis\s+Digital/i);
      expect(ans).toMatch(/Baik\s+Sekali/i);
      expect(ans).toMatch(/Nomor\s+SK/i);
      expect(ans).toMatch(/Masa\s+berlaku/i);
    } finally {
      fs.writeFileSync(indexPath, before);
    }
  });

  test('schedule-only question without wave triggers schedule overview prompt', async () => {
    const res = await query('jadwal PMB');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-schedule-overview');
    expect(String(res.answer || '')).toMatch(/gelombang/i);
  });

  test('hobby business signals: "tawar-menawar" maps to Bisnis Digital (handles "cocokan" typo)', async () => {
    const res = await query('kalo anak saya suka tawar menawar cocokan masuk apa?');
    expect(res && res.success).toBe(true);
    expect(String(res.source || '')).toMatch(/^rag-major-recommendation/);
    expect(String(res.answer || '')).toMatch(/Bisnis\s+Digital/i);
    expect(String(res.answer || '')).not.toMatch(/Sistem\s+Komputer/i);
  });

  test('coding hobby routes to Teknologi Informasi (TI)', async () => {
    const res = await query('hoby saya suka ngoding cocok jurusan apa?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-major-recommendation-hoby-doc-lines');
    expect(String(res.answer || '')).toMatch(/Teknologi\s+Informasi|TI/i);
  });

  test('unknown hobby does not default to SK (asks for concrete activity examples)', async () => {
    const res = await query('anak saya suka memasak cocok jurusan apa?');
    expect(res && res.success).toBe(true);
    const ans = String(res.answer || '');
    // Should not drift into a specific major like SK.
    expect(ans).not.toMatch(/Sistem\s+Komputer/i);
  });

  test('wave list question returns available waves (no wave guessing)', async () => {
    const res = await query('Ada gelombang berapa aja emangnya kak?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-wave-list');
    expect(String(res.answer || '')).toMatch(/gelombang\s+pmb/i);
    expect(String(res.answer || '')).not.toMatch(/Anda ingin informasi apa untuk gelombang/i);
  });

  test('confidence threshold: below 0.65 is treated as no answer', async () => {
    const prev = process.env.RAG_MIN_CONFIDENCE_SCORE;
    process.env.RAG_MIN_CONFIDENCE_SCORE = '0.65';

    const res = await query('Apa persyaratan untuk melakukan pendaftaran kuliah di STIKOM Bali?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-low-confidence');
    expect(res.answer).toBeNull();
    expect(typeof res.confidenceScore).toBe('number');
    expect(res.confidenceScore).toBeLessThan(0.65);

    if (prev === undefined) delete process.env.RAG_MIN_CONFIDENCE_SCORE;
    else process.env.RAG_MIN_CONFIDENCE_SCORE = prev;
  });

  test('program registration fee question returns short answer (SI)', async () => {
    const res = await query('berapa biaya pendaftaran prodi si');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-program-fee-registration');
    expect(String(res.answer || '')).toMatch(/Sistem\s+Informasi/i);
    expect(String(res.answer || '')).toMatch(/Rp\s*500\.000/i);
    // Keep it short (avoid sending multi-page table to WhatsApp).
    expect(String(res.answer || '').length).toBeLessThan(240);
  });

  test('fee breakdown follow-up for SI returns structured breakdown (not program list)', async () => {
    const res = await query('biaya lengkap prodi si ada apa saja?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-breakdown');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/Sistem\s+Informasi/i);
    expect(answer).toMatch(/Pendaftaran/i);
    expect(answer).toMatch(/Dana\s+Pendidikan\s+Pokok/i);
    expect(answer).toMatch(/Biaya\s+Pendidikan\s+Per\s+Semester/i);

    // Should answer fee components, not switch to listing all programs.
    expect(answer).not.toMatch(/Program\s+studi\s+yang\s+tersedia/i);
    expect(answer).not.toMatch(/Program\s+studi\s+yang\s+tersedia\s+di/i);

    // Should not leak document contact headers (OCR noise).
    expect(answer).not.toMatch(/\bhotline\b/i);
    expect(answer).not.toMatch(/\bemail\b/i);
    expect(answer).not.toMatch(/\bwebsite\b/i);
    expect(answer).not.toMatch(/\bfax\b/i);
  });

  test('UKT/per-semester question for SI returns semester-only fee (no full breakdown)', async () => {
    const res = await query('berapa biaya ukt prodi si?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-semester-only');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/Sistem\s+Informasi/i);
    expect(answer).toMatch(/biaya\s+pendidikan\s+per\s+semester|UKT/i);
    expect(answer).toMatch(/Rp\s*[0-9]/i);

    // Should not include other components.
    expect(answer).not.toMatch(/Dana\s+Pendidikan\s+Pokok/i);
    expect(answer).not.toMatch(/\bPendaftaran\b/i);
    expect(answer).not.toMatch(/Jas|Kaos|Pengalaman\s+Industri/i);
  });

  test('fee breakdown: prior dual-degree mention does not override current SI shorthand', async () => {
    // Simulate provider anchoring: prior context + Follow-up marker.
    const anchored = 'Saya mau tanya HELP University dual degree.\nFollow-up: biaya lengkap si ada apa saja?';
    const res = await query(anchored);
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-breakdown');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/Sistem\s+Informasi/i);
    expect(answer).not.toMatch(/HELP\b/i);
    expect(answer).not.toMatch(/Malaysia/i);
  });

  test('general dual degree question lists UTB, DNUI, and HELP', async () => {
    const res = await query('apakah ada program dual degree di stikom?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-dual-degree-list');
    const answer = String(res.answer || '');
    expect(answer).toMatch(/UTB/i);
    expect(answer).toMatch(/DNUI/i);
    expect(answer).toMatch(/HELP/i);
  });

  test('double degree international question lists only international partners', async () => {
    const res = await query('apakah ada di stikom program double degree internasional?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-dual-degree-list');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/DNUI/i);
    expect(answer).toMatch(/HELP/i);
    expect(answer).not.toMatch(/UTB\b/i);
  });

  test('double degree national question lists only UTB', async () => {
    const res = await query('apakah ada di stikom program double degree nasional?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-dual-degree-list');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/UTB/i);
    expect(answer).not.toMatch(/DNUI\b/i);
    expect(answer).not.toMatch(/HELP\b/i);
  });

  test('dual/double degree discount question returns only DPP discount list (no UTB/DNUI/HELP)', async () => {
    const res = await query('kalau biaya untuk double degree apakah ada potongan biaya?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-dual-degree-dpp-discount');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/Potongan\s+DPP/i);
    expect(answer).toMatch(/Double\s*\/\s*Dual\s*Degree/i);
    expect(answer).toMatch(/Gelombang\s+Khusus/i);
    expect(answer).toMatch(/Gelombang\s+I\b/i);
    expect(answer).toMatch(/Gelombang\s+II\b/i);
    expect(answer).toMatch(/Gelombang\s+III\b/i);
    expect(answer).toMatch(/Gelombang\s+IV\b/i);
    expect(answer).toMatch(/Rp\.?\s*3\.000\.000/i);
    expect(answer).toMatch(/Rp\.?\s*2\.000\.000/i);
    expect(answer).toMatch(/Rp\.?\s*1\.500\.000/i);
    expect(answer).toMatch(/Rp\.?\s*1\.000\.000/i);
    expect(answer).toMatch(/Rp\.?\s*500\.000/i);

    // Must not mention specific partner universities in this UX.
    expect(answer).not.toMatch(/UTB\b/i);
    expect(answer).not.toMatch(/DNUI\b/i);
    expect(answer).not.toMatch(/HELP\b/i);
  });

  test('current wave question returns currently open waves (realtime by date)', async () => {
    // 2026-04-01 in WITA (UTC+8) => 2026-04-01T04:00:00Z
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-04-01T04:00:00.000Z'));

    const res = await query('sekarang gelombang berapa yang lagi buka?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-current-open-waves');
    expect(String(res.answer || '')).toMatch(/sedang\s+buka/i);
    expect(String(res.answer || '')).toMatch(/Gelombang\s+II\s+B/i);
    expect(String(res.answer || '')).toMatch(/29\s+Maret\s+2026\s*[–-]\s*18\s+April\s+2026/i);

    jest.useRealTimers();
  });

  test('current wave question before first window returns upcoming wave', async () => {
    // 2025-10-10 in WITA => 2025-10-10T04:00:00Z
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-10-10T04:00:00.000Z'));

    const res = await query('gelombang apa yang sekarang terbuka?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-current-open-waves');
    expect(String(res.answer || '')).toMatch(/belum\s+ada\s+gelombang\s+yang\s+sedang\s+buka/i);
    expect(String(res.answer || '')).toMatch(/Gelombang\s+Khusus/i);
    expect(String(res.answer || '')).toMatch(/28\s+Oktober\s+2025\s*[–-]\s*27\s+Desember\s+2025/i);

    jest.useRealTimers();
  });

  test('wave list phrasing variants still return wave list', async () => {
    const qs = [
      'gelombang apa aja?',
      'gelombang berapa?',
      'berapa gelombang?',
      'ada gelombang apa saja?'
    ];

    for (const q of qs) {
      const res = await query(q);
      expect(res && res.success).toBe(true);
      expect(res.source).toBe('rag-wave-list');
    }
  });

  test('anchored follow-up still parses wave list from current question only', async () => {
    const q = 'jadwal PMB\nFollow-up: ada gelombang berapa aja?';
    const res = await query(q);
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-wave-list');
  });

  test('mentions specific wave without intent triggers clarify-wave (not wave list)', async () => {
    const res = await query('gelombang 3 a');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-clarify-wave');
    expect(String(res.answer || '')).toMatch(/Anda ingin informasi apa/i);
  });

  test('must-pay phrasing counts as intent (does not trigger clarify-wave menu)', async () => {
    const res = await query('gelombang 2 b jadi berapa saya harus bayar?');
    expect(res && res.success).toBe(true);
    expect(res.source).not.toBe('rag-clarify-wave');
  });

  test('schedule for roman-only wave is grouped and deduped (no repeated IV A/B/C blocks)', async () => {
    const res = await query('jadwal gelombang 4');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-schedule-rule-grouped');

    const answer = String(res.answer || '');
    const count = (re) => (answer.match(re) || []).length;

    expect(count(/\n-\s*IV\s+A\b/g)).toBe(1);
    expect(count(/\n-\s*IV\s+B\b/g)).toBe(1);
    expect(count(/\n-\s*IV\s+C\b/g)).toBe(1);

    // Ensure the choices line isn't duplicated like "IV A, IV A".
    expect(answer).not.toMatch(/IV\s+A\s*,\s*IV\s+A/i);
    expect(answer).not.toMatch(/IV\s+B\s*,\s*IV\s+B/i);
    expect(answer).not.toMatch(/IV\s+C\s*,\s*IV\s+C/i);
  });

  test('PMB overview multi-aspect question should not be hijacked by schedule overview prompt', async () => {
    const q = 'Jelaskan informasi Penerimaan Mahasiswa Baru (PMB) ITB STIKOM Bali berdasarkan dokumen: alur pendaftaran, syarat/dokumen, jadwal (jika ada), dan kontak/kanal pendaftaran (jika ada).';
    const res = await query(q);
    expect(res && res.success).toBe(true);
    expect(res.source).not.toBe('rag-schedule-overview');
    expect(res.source).not.toBe('rag-schedule-rule');
    // Without OPENAI_API_KEY the engine should fall back to this response.
    expect(res.source).toBe('rag-no-ai');
  });

  test('ranking scholarship question is not misrouted to enrollment discount', async () => {
    const res = await query('Saya ingin tanya apakah ada potongan/beasiswa kalau saya ranking di kelas?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-ranking-rule');
    expect(String(res.answer || '')).toMatch(/potongan\s+dpp/i);
    expect(String(res.answer || '')).toMatch(/ranking/i);
    expect(String(res.answer || '')).not.toMatch(/Potongan biaya pendaftaran yang tersedia/i);
    // Avoid confusing duplicate category bullets when the % is identical.
    const answer = String(res.answer || '');
    expect(answer).not.toMatch(/-\s*Sekolah tertentu[\s\S]*-\s*SMA\/K\/MA lainnya/i);
  });

  test('ranking follow-up mentioning semesters is not misrouted to fee breakdown', async () => {
    const res = await query('Saya di semester 1 ranking 1 dan semester 2 ranking 5');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-ranking-rule');
    const answer = String(res.answer || '');
    expect(answer).toMatch(/ranking/i);
    expect(answer).not.toMatch(/rangkuman\s+rincian\s+biaya/i);
  });

  test('follow-up question about "sekolah tertentu" is answered (no web fallback)', async () => {
    const res = await query('apa yang dimaksud sekolah tertentu?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-ranking-rule');
    expect(String(res.answer || '')).toMatch(/Maksud\s+"sekolah tertentu"/i);
  });

  test('asking which schools are in the lampiran does not return a misleading short list', async () => {
    const res = await query('sekolah apa saja yang ada di daftar?');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-ranking-rule');
    expect(String(res.answer || '')).toMatch(/daftar\s+sekolah/i);
    expect(String(res.answer || '')).toMatch(/cukup\s+panjang/i);
  });

  test('general scholarship question returns types overview first', async () => {
    const res = await query('saya mau tau tentang beasiswa yang ada di stikom');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-overview');
    const answer = String(res.answer || '').toLowerCase();
    expect(answer).toMatch(/beberapa\s+jenis/);
    expect(answer).toMatch(/ranking/);
    expect(answer).toMatch(/prestasi/);
    expect(answer).toMatch(/lokal\s*\/\s*nasional\s*\/\s*internasional/);
    expect(answer).not.toMatch(/potongan\s+biaya\s+pendaftaran/);
  });

  test('short reply "ranking" returns ranking scholarship explanation (not generic fallback)', async () => {
    const res = await query('ranking');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-scholarship-ranking-rule');
    expect(String(res.answer || '')).toMatch(/ranking\s+di\s+kelas/i);
    expect(String(res.answer || '')).toMatch(/potongan\s+dpp/i);
  });

  test('DNUI follow-up "rangkum biaya lainnya" returns main fee components (no semester-5 drift)', async () => {
    const q = 'berapa biaya pendaftaran dual degree DNUI\nFollow-up: tolong rangkum biaya lainnya';
    const res = await query(q);
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-breakdown');

    const answer = String(res.answer || '');
    expect(answer).toMatch(/Dana\s+Pendidikan\s+Pokok/i);
    expect(answer).toMatch(/Rp\s*20\.000\.000/i);
    expect(answer).toMatch(/Bahasa\s+Mandarin/i);
    expect(answer).toMatch(/Rp\s*5\.000\.000/i);
    expect(answer).toMatch(/(Biaya\s+)?Pendidikan\s+Per\s+Semester/i);
    expect(answer).toMatch(/Rp\s*16\.000\.000/i);

    // The follow-up asked for other fee components; don't jump to thesis/semester-5 penalties.
    expect(answer).not.toMatch(/semester\s*5/i);
    expect(answer).not.toMatch(/tesis/i);
  });

  test('UTB fee breakdown works even for short query', async () => {
    const res = await query('rincian biaya utb');
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-breakdown');
    const answer = String(res.answer || '');
    expect(answer).toMatch(/UTB/i);
    expect(answer).toMatch(/Dana\s+Pendidikan\s+Pokok/i);
  });

  test('follow-up asking HELP after DNUI returns HELP breakdown (not DNUI)', async () => {
    const q = 'kalo biaya pendaftaran dnui berapa?\nFollow-up: kalo biaya pendaftaran help?';
    const res = await query(q);
    expect(res && res.success).toBe(true);
    expect(res.source).toBe('rag-fee-breakdown');
    const answer = String(res.answer || '');
    expect(answer).toMatch(/HELP/i);
    expect(answer).toMatch(/Malaysia/i);
    // Should not keep answering DNUI in this follow-up.
    expect(answer).not.toMatch(/DNUI/i);

    // Ensure the main fee table rows are present (not just repeated registration fee).
    expect(answer).toMatch(/Dana\s+Pendidikan\s+Pokok/i);
    expect(answer).toMatch(/Rp\s*20\.000\.000/i);
    expect(answer).toMatch(/Bahasa\s+Inggris/i);
    expect(answer).toMatch(/Rp\s*5\.000\.000/i);
    expect(answer).toMatch(/Biaya\s+Pendidikan\s+per\s+semester/i);
    expect(answer).not.toMatch(/Ujian\/Subject/i);

    // Avoid duplicated "Pendaftaran" bullets.
    const pCount = (answer.match(/-\s*Pendaftaran\s*:/gi) || []).length;
    expect(pCount).toBe(1);
  });
});
