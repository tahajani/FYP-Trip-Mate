// services/moderation.js  chat moderation for group chat: rules first (fast, exact), then the optional ML service.
// Contract used by socket/groupChat.js: moderate(text) -> { allowed, label, score?, source, reason? }

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// Keep in sync with ml-service/text_norm.py. Used only for matching; the stored message is unchanged.
function normalize(text) {
  let t = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/[013457@$]/g, (c) => LEET[c]);
  t = t.replace(/\b(?:[a-z][\s._\-*]+){3,}[a-z]\b/g, (m) => m.replace(/[\s._\-*]+/g, '')); // "g a n d u" -> "gandu"
  t = t.replace(/([a-z])\1{2,}/g, '$1$1');
  return t.replace(/\s+/g, ' ').trim();
}

// Only words that are abusive in EVERY context. Context-dependent words (pagal, bakwas, bekar, kutta) are left to ML.
const BLOCKLIST = {
  abuse: [
    'chutiya', 'chutia', 'chootiya', 'chutiye', 'bhenchod', 'behenchod', 'banchod', 'bhanchod',
    'madarchod', 'maderchod', 'gandu', 'gashti', 'harami', 'haramzada', 'haramzade', 'haramzadi', 'haramkhor',
    'kanjar', 'randi', 'bhosdi', 'bhosdike',
  ],
  threat: [], sexual: [], spam: [],
};

// Whole-word match where every letter may repeat ("chutiyaaa", "gandduu").
// Whole word on purpose: a prefix match would block "gandum" (wheat) because it starts with "gandu".
const PATTERNS = Object.entries(BLOCKLIST).flatMap(([label, words]) =>
  words.map((w) => ({ label, re: new RegExp(`\\b${w.split('').map((c) => `${c}+`).join('')}\\b`) })));

const BLOCK_REASON = 'Ye message community rules ke khilaf hai, is liye bheja nahi gaya.';

function ruleCheck(text) {
  const t = normalize(text);
  for (const { label, re } of PATTERNS) {
    if (re.test(t)) return { allowed: false, label, source: 'rules', reason: BLOCK_REASON };
  }
  return { allowed: true, label: 'ok', source: 'rules' };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// mlCheck(text, timeoutMs) -> { label, score } (score = probability of that label).
// threshold: block only when label !== 'ok' and score >= threshold (0.85 chosen from the validation table).
// failOpen: when the ML service is down or slow, allow the message (chat keeps working) and log it.
function makeModerate({ mlCheck = null, threshold = 0.85, timeoutMs = 800, failOpen = true, logger = console } = {}) {
  return async function moderate(text) {
    const rule = ruleCheck(text);
    if (!rule.allowed) return rule;
    if (!mlCheck) return rule;

    try {
      const r = await withTimeout(Promise.resolve(mlCheck(text, timeoutMs)), timeoutMs);
      const label = String(r?.label ?? 'ok');
      const score = Number(r?.score ?? 0);
      if (label !== 'ok' && score >= threshold) {
        return { allowed: false, label, score, source: 'ml', reason: BLOCK_REASON };
      }
      return { allowed: true, label, score, source: 'ml' };
    } catch (err) {
      logger.warn?.(`[moderation] ML check failed: ${err.message}`);
      if (failOpen) return { allowed: true, label: 'unknown', source: 'ml-error' };
      return { allowed: false, label: 'unknown', source: 'ml-error', reason: 'Moderation abhi available nahi, thori der baad try karein.' };
    }
  };
}

module.exports = { normalize, ruleCheck, makeModerate, BLOCKLIST };