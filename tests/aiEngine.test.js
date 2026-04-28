jest.mock('openai', () => {
  const createMock = jest.fn().mockResolvedValue({
    choices: [
      {
        message: { content: 'Jawaban generatif yang bagus.' }
      }
    ],
    usage: {
      prompt_tokens: 1,
      completion_tokens: 1,
      total_tokens: 2
    }
  });

  return {
    OpenAI: jest.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: createMock
        }
      }
    })),
    __createMock: createMock
  };
});

describe('AIReplyEngine', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('does not include CONFIDENCE or SOURCE_CHUNKS in visible AI reply text', async () => {
    const { AIReplyEngine } = require('../src/engine/aiEngine');
    const ai = new AIReplyEngine('fake-key', 'gpt-5.2', { timeoutMs: 1000 });
    const result = await ai.getRagAnswer('Berapa biaya pendaftaran?', 'Sumber: daftar biaya 2026', 'SEMI', '');

    expect(result.success).toBe(true);
    expect(result.reply).not.toMatch(/CONFIDENCE:\s*HIGH|SOURCE_CHUNKS:/i);
    expect(result.reply).toMatch(/Mau saya jelaskan lagi bagian lain\?/i);
  });
});
