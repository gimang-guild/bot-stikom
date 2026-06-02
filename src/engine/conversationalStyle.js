// Simplified conversational style formatter — minimal readability only.
function decorateBotAnswerText(rawAnswerText /*, inboundUserText - intentionally unused */) {
  const body = String(rawAnswerText || '');
  if (!body.trim()) return body;

  // Normalize non-breaking spaces and collapse excessive whitespace
  let out = body.replace(/\u00A0/g, ' ');
  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/\r\n/g, '\n');

  // Collapse 3+ newlines into 2 and trim paragraphs
  out = out.replace(/\n{3,}/g, '\n\n');
  const paragraphs = out.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  out = paragraphs.join('\n\n');

  // Minor punctuation spacing normalization
  out = out.replace(/\s+([,;.!?])/g, '$1');
  out = out.replace(/([!?])([^\n\s])/g, '$1 $2');

  return out.trim();
}

module.exports = { decorateBotAnswerText };