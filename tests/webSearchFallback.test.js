jest.mock('../src/engine/webIngest', () => {
  const { URL } = require('url');
  return {
    normalizeUrl: jest.fn((u) => new URL(String(u))),
    hostAllowed: jest.fn(() => true),
    fetchHtml: jest.fn(async () => '<html>dummy</html>'),
    htmlToText: jest.fn(() => {
      // Simulate nav/menu text that often contains faculty list items.
      return [
        'Akademik',
        'Program Pascasarjana Magister Komputer (S2)',
        'Fakultas Informatika dan Komputer',
        'Fakultas Bisnis dan Vokasi',
        'Penelitian dan Pengabdian Masyarakat',
        'Info Akademik'
      ].join('\n');
    }),
    fetchRobotsTxt: jest.fn(async () => 'User-agent: *\nContent-Signal: search=yes\nAllow: /\n'),
    parseContentSignal: jest.fn((robots) => ({ raw: robots, map: { search: 'yes' } })),
    extractTitle: jest.fn(() => 'Seed')
  };
});

const { webSearchFallbackAnswer } = require('../src/engine/webSearchFallback');
const webIngest = require('../src/engine/webIngest');

describe('webSearchFallbackAnswer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.ENABLE_WEB_SEARCH_FALLBACK = 'true';
    process.env.WEB_SEARCH_SEED_URL = 'https://www.stikom-bali.ac.id/id/';
    process.env.WEB_SEARCH_ALLOWLIST = 'www.stikom-bali.ac.id';
    delete process.env.WEB_SEARCH_ALLOW_IF_MISSING_SIGNAL;
  });

  test('academics: faculty question extracts faculty lines from seed page quick scan', async () => {
    const r = await webSearchFallbackAnswer('fakultas apa saja yang ada di stikom?');

    expect(r.ok).toBe(true);
    expect(r.intent).toBe('academics');
    expect(r.answer).toMatch(/Fakultas Informatika dan Komputer/);
    expect(r.answer).toMatch(/Fakultas Bisnis dan Vokasi/);

    // Should not need crawling; only seed fetch.
    expect(webIngest.fetchHtml).toHaveBeenCalledTimes(1);
  });
});
