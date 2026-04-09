const prisma = require('../db');

function parseCacheTtlMs() {
  const raw = process.env.KEYWORD_RULES_CACHE_TTL_MS;
  if (raw === undefined || raw === null) return 5000;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n) || n < 0) return 5000;
  return n;
}

let cachedCompiled = null;
let cachedExpiresAt = 0;

function compileRulesForFastMatch(rules) {
  const compiled = {
    exact: [],
    starts_with: [],
    contains: [],
    regex: [],
  };

  const list = Array.isArray(rules) ? rules : [];
  for (const rule of list) {
    if (!rule || rule.active === false) continue;
    const mt = String(rule.matchType || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(compiled, mt)) continue;

    const keyword = String(rule.keyword || '');
    const keywordLower = keyword.trim().toLowerCase();

    if (mt === 'regex') {
      if (!keyword) continue;
      try {
        const re = new RegExp(keyword, 'i');
        compiled.regex.push({ keyword, response: rule.response, priority: rule.priority, re });
      } catch (err) {
        console.error(`[findReplyByRules] ✗ Invalid regex: "${keyword}" - ${err && err.message ? err.message : String(err)}`);
      }
      continue;
    }

    if (!keywordLower) continue;
    compiled[mt].push({ keyword, keywordLower, response: rule.response, priority: rule.priority });
  }

  return compiled;
}

async function getCompiledActiveRules() {
  // Defensive: some runtimes/tests may not provide keywordReply on prisma.
  if (!prisma || !prisma.keywordReply || typeof prisma.keywordReply.findMany !== 'function') return null;

  const ttlMs = parseCacheTtlMs();
  const now = Date.now();
  if (cachedCompiled && ttlMs > 0 && now < cachedExpiresAt) return cachedCompiled;

  const allActive = await prisma.keywordReply.findMany({
    where: { active: true },
    orderBy: { priority: 'desc' },
  });

  const compiled = compileRulesForFastMatch(allActive);
  cachedCompiled = compiled;
  cachedExpiresAt = ttlMs > 0 ? (now + ttlMs) : 0;
  return compiled;
}

async function findReplyByRules(text, options) {
  const includeFallback = !!(options && options.includeFallback);
  const lowered = String(text || '').trim().toLowerCase();

  // Defensive: some runtimes/tests may not provide keywordReply on prisma.
  const compiled = await getCompiledActiveRules().catch(() => null);
  if (!compiled) {
    if (includeFallback && prisma && prisma.setting && typeof prisma.setting.findUnique === 'function') {
      const fallback = await prisma.setting.findUnique({ where: { key: 'fallback_message' } });
      return fallback ? fallback.value : null;
    }
    return null;
  }

  // Precedence is intentional: exact > starts_with > contains > regex
  for (const rule of compiled.exact) {
    if (rule.keywordLower === lowered) {
      console.log(`[findReplyByRules] ✓ Exact match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  for (const rule of compiled.starts_with) {
    if (lowered.startsWith(rule.keywordLower)) {
      console.log(`[findReplyByRules] ✓ Starts-with match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  for (const rule of compiled.contains) {
    if (lowered.includes(rule.keywordLower)) {
      console.log(`[findReplyByRules] ✓ Contains match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  for (const rule of compiled.regex) {
    try {
      if (rule.re && rule.re.test(text)) {
        console.log(`[findReplyByRules] ✓ Regex match: /${rule.keyword}/ (priority ${rule.priority})`);
        return rule.response;
      }
    } catch {
      // ignore
    }
  }

  if (includeFallback) {
    console.log('[findReplyByRules] No keyword match found, using fallback');
    const fallback = await prisma.setting.findUnique({ where: { key: 'fallback_message' } });
    return fallback ? fallback.value : null;
  }

  console.log('[findReplyByRules] No keyword match found');
  return null;
}

module.exports = { findReplyByRules };
