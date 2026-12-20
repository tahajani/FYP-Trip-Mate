// Cleans an assistant reply before it is saved and sent to the app.
// The model sometimes answers in markdown (**bold**, # headings, * bullets, `code`, tables) even when asked not to;
// the app shows plain text, so those marks would appear as raw "**" and "#". This keeps the text and its structure:
//   "## Day 1"        -> "Day 1:"          (a section title)
//   "* **Lahore Fort**" -> "- Lahore Fort" (one bullet style)
//   "1) Food Street"  -> "1. Food Street"  (one numbered style)
function cleanReply(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((raw) => {
    let t = raw.trim();
    if (/^\|?\s*:?-{3,}/.test(t)) return null; // markdown table divider row
    if (/^\|.*\|$/.test(t)) t = t.slice(1, -1).split('|').map((c) => c.trim()).filter(Boolean).join(' - '); // table row -> one line
    const heading = /^#{1,6}\s+(.*)$/.exec(t);
    if (heading) t = heading[1].replace(/[:\s]+$/, '') + ':';
    t = t.replace(/^[*•●▪-]\s+/, '- ');          // any bullet -> "- "
    t = t.replace(/^(\d+)[)\]]\s+/, '$1. ');       // "1)" -> "1."
    t = t.replace(/\*\*\*?|__/g, '');              // bold / bold-italic marks
    t = t.replace(/(^|[\s(])\*(\S[^*]*?\S|\S)\*(?=[\s).,!?:;]|$)/g, '$1$2'); // *italic* -> italic
    t = t.replace(/`+/g, '');                      // code marks
    t = t.replace(/^>\s?/, '');                    // quote marks
    t = t.replace(/~~/g, '');                      // strike-through marks
    t = t.replace(/(^|\s)_([^_\s][^_]*?)_(?=[\s.,!?:;)]|$)/g, '$1$2'); // _italic_ -> italic
    t = t.replace(/\*+/g, (m, i, s) => (/\d\s*$/.test(s.slice(0, i)) && /^\s*\d/.test(s.slice(i + m.length)) ? m : '')); // any stray * left (keeps 5*3)
    t = t.replace(/^-\s*$/, '');                   // a bullet with nothing after it
    return t.replace(/\s{2,}/g, ' ').trim();
  }).filter((l) => l !== null);
  // at most one empty line in a row, none at the start or end
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Old messages were saved before this cleanup existed, so the history route cleans assistant messages too.
function cleanMessages(messages) {
  return (messages || []).map((m) => (m && m.role === 'assistant' ? { ...m, content: cleanReply(m.content) } : m));
}

module.exports = { cleanReply, cleanMessages };