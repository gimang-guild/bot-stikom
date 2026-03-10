const prisma = require('../db');

async function findReplyByRules(text) {
  const lowered = text.trim().toLowerCase();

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

  // 2. Contains (substring, sorted by priority)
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

  // 3. Regex (sorted by priority)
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

  // 4. Default fallback
  console.log('[findReplyByRules] No match found, using fallback');
  const fallback = await prisma.setting.findUnique({ where: { key: 'fallback_message' } });
  return fallback ? fallback.value : null;
}

module.exports = { findReplyByRules };
