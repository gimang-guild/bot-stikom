const prisma = require('../db');

async function findReplyByRules(text, options) {
  const includeFallback = !!(options && options.includeFallback);
  const lowered = String(text || '').trim().toLowerCase();

  // Defensive: some runtimes/tests may not provide keywordReply on prisma.
  if (!prisma || !prisma.keywordReply || typeof prisma.keywordReply.findMany !== 'function') {
    if (includeFallback && prisma && prisma.setting && typeof prisma.setting.findUnique === 'function') {
      const fallback = await prisma.setting.findUnique({ where: { key: 'fallback_message' } });
      return fallback ? fallback.value : null;
    }
    return null;
  }

  // 1. Exact keyword (case-insensitive) - fetch all and compare in JS
  const allExact = await prisma.keywordReply.findMany({
    where: { matchType: 'exact', active: true },
    orderBy: { priority: 'desc' },
  });
  
  for (const rule of allExact) {
    if (rule.keyword.toLowerCase() === lowered) {
      console.log(`[findReplyByRules] ✓ Exact match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  // 2. Starts with (prefix match, sorted by priority)
  const startsWith = await prisma.keywordReply.findMany({
    where: { matchType: 'starts_with', active: true },
    orderBy: { priority: 'desc' },
  });
  for (const rule of startsWith) {
    const ruleLower = String(rule.keyword || '').toLowerCase();
    if (!ruleLower) continue;
    if (lowered.startsWith(ruleLower)) {
      console.log(`[findReplyByRules] ✓ Starts-with match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  // 3. Contains (substring, sorted by priority)
  const contains = await prisma.keywordReply.findMany({
    where: { matchType: 'contains', active: true },
    orderBy: { priority: 'desc' },
  });
  for (const rule of contains) {
    const ruleLower = rule.keyword.toLowerCase();
    if (lowered.includes(ruleLower)) {
      console.log(`[findReplyByRules] ✓ Contains match: "${rule.keyword}" (priority ${rule.priority})`);
      return rule.response;
    }
  }

  // 4. Regex (sorted by priority)
  const regexes = await prisma.keywordReply.findMany({
    where: { matchType: 'regex', active: true },
    orderBy: { priority: 'desc' },
  });
  for (const rule of regexes) {
    try {
      const re = new RegExp(rule.keyword, 'i');
      if (re.test(text)) {
        console.log(`[findReplyByRules] ✓ Regex match: /${rule.keyword}/ (priority ${rule.priority})`);
        return rule.response;
      }
    } catch (err) {
      console.error(`[findReplyByRules] ✗ Invalid regex: "${rule.keyword}" - ${err.message}`);
      continue;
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
