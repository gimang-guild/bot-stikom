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

  test('appends CONFIDENCE and SOURCE_CHUNKS when model reply is missing them', async () => {
    const { AIReplyEngine } = require('../src/engine/aiEngine');
    const ai = new AIReplyEngine('fake-key', 'gpt-5.2', { timeoutMs: 1000 });
    const result = await ai.getRagAnswer('Berapa biaya pendaftaran?', 'Sumber: daftar biaya 2026');

    expect(result.success).toBe(true);
    expect(result.reply).toMatch(/CONFIDENCE:\s*HIGH/i);
    expect(result.reply).toMatch(/SOURCE_CHUNKS:/i);
    expect(result.reply).toContain('Sumber: daftar biaya 2026');
  });
});
