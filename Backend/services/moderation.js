// services/moderation.js  chat moderation for group chat, three layers:
//   1. blocklist: words that are abusive in every context            -> block
//   2. ML service (ml-service/service.py): pAbuse >= BLOCK           -> block
//                                          pAbuse >= FLAG            -> flag (delivered, marked for the admin)
//   3. directed insult: a mild insult aimed at a person ("tu bekar hai", "you are stupid") -> flag
//      while the same word about a thing ("bekar hotel", "stupid weather") passes.
// Contract used by socket/groupChat.js: moderate(text) -> { allowed, action: 'allow'|'flag'|'block', label, score?, source, reason? }

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// Keep in sync with ml-service/text_norm.py normalize(). Used only for matching; the stored message is unchanged.
function normalize(text) {
  let t = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/[013457@$]/g, (c) => LEET[c]);
  t = t.replace(/([a-z])[*._-]+(?=[a-z])/g, '$1'); // "ch*u*t.iya" -> "chutiya" (symbols inside a word)
  t = t.replace(/\b(?:[a-z][\s._\-*]+){3,}[a-z]\b/g, (m) => m.replace(/[\s._\-*]+/g, '')); // "g a n d u" -> "gandu"
  t = t.replace(/([a-z])\1{2,}/g, '$1$1');
  return t.replace(/\s+/g, ' ').trim();
}

// Keep in sync with ml-service/text_norm.py phonetic(): Roman Urdu spelling variants -> one form.
function phonetic(t) {
  return t.replace(/q/g, 'k').replace(/ph/g, 'f').replace(/w/g, 'v')
    .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a')
    .replace(/([a-z])\1+/g, '$1');
}
const prepare = (text) => phonetic(normalize(text));

// 1. Words that are vulgar or abusive in EVERY context, by category (the category is stored with the message).
// Matching uses the phonetic form (whole words only), so "chutiya", "chootiya", "chutiyaaa" and "ch0tiya"
// match one entry, while "gandum" (wheat) or "jaantu" (darling) do not match "gand" or "jaant".
const BLOCKLIST = {
  sexual: [
    'phuddi', 'phudi', 'puddi', 'pudi', 'fuddi', 'fudi', 'lun', 'lund', 'laura', 'lauda', 'laude', 'laure', 'lora', 'lode',
    'chud', 'chuda', 'chudi', 'chudai', 'chudte', 'chudna', 'chudne', 'chudwa', 'chudwaya', 'chodu',
    'mamme', 'mumme', 'jhant', 'jhaant', 'jaant', 'bund', 'gand', 'randi', 'bhosda', 'bhosdi', 'bhosdike', 'bsdk',
    'fuck', 'fucker', 'fucking', 'motherfucker', 'dick', 'pussy', 'asshole', 'boobs',
  ],
  abuse: [
    'chutiya', 'chutia', 'chutiye', 'bhenchod', 'behenchod', 'banchod', 'bhanchod', 'benchod',
    'madarchod', 'maderchod', 'gandu', 'gashti', 'harami', 'haramzada', 'haramzade', 'haramzadi', 'haramkhor',
    'kanjar', 'kanjari', 'dalla', 'dalle', 'dalli', 'bharwa', 'bharwe', 'barwa', 'barwe', 'bitch', 'bastard',
  ],
};

// Threats: phrases on the phonetic form (maar -> mar, qatal -> katal). Blocked with the label 'threat'.
const THREATS = [
  /\b(jan se )?mar (dunga|dungi|denge|dalunga|dalungi|dalenge|du|dun|duga)\b/,
  /\bgoli mar/, /\bkatal kar/, /\b(gala|gardan) kat/, /\bjala (dunga|dungi|denge)\b/,
  /\bkil (you|u|kar)\b/, /\bi( vil|ll) kil\b/, /\b(i )?(vil|gona|going to) (beat|kil|hurt|shoot)\b/,
];

// 3. Mild insults: rude about a PERSON, normal about a thing. Not blocked on their own.
const MILD_INSULTS = [
  'bekar', 'bekaar', 'jahil', 'jaahil', 'pagal', 'paagal', 'ullu', 'gadha', 'gadhe', 'gadhi', 'kutta', 'kutte', 'kutti',
  'kamina', 'kamine', 'kameena', 'kameene', 'kamini', 'ghatiya', 'bewakoof', 'bewaqoof', 'bevakuf', 'bakwas', 'bakwaas',
  'badtameez', 'nikamma', 'nikamme', 'jhoota', 'chor', 'idiot', 'stupid', 'loser', 'dumb', 'fool', 'moron', 'useless',
  'bawaseer', 'bawasir', 'suar', 'sooar', 'khota', 'khote', 'chuha', 'ganda', 'gandi', 'kaminey', 'kanjus',
];
// Phrases that are rude on their own (no person word needed): flagged, not blocked.
const RUDE_PHRASES = [/\bdafa ho/, /\bdafa hoja/, /\bshut up\b/, /\bchup kar\b/, /\bbakvas band kar/];
// Words that point at a person: Roman Urdu second person, English "you", and "insaan/aadmi/banda" (a person).
const PERSON = [
  'tu', 'tum', 'tera', 'teri', 'tere', 'tujhe', 'tujh', 'tumhara', 'tumhari', 'tumhare', 'tumhe', 'tumhein', 'ap', 'aap', 'apka', 'aapka',
  'you', 'u', 'ur', 'your', 'youre', 'insan', 'insaan', 'admi', 'aadmi', 'banda', 'bandi', 'larka', 'larki',
];
const WINDOW = 3; // the insult and the person word are at most 3 words apart

const wordRe = (w) => new RegExp(`\\b${w}\\b`);
const BLOCK_RES = Object.entries(BLOCKLIST).flatMap(([label, words]) =>
  [...new Set(words.map(phonetic))].map((w) => ({ label, re: wordRe(w) })));
const MILD = new Set(MILD_INSULTS.map(phonetic));
const PERSON_SET = new Set(PERSON.map(phonetic));

const BLOCK_REASON = 'This message goes against the community rules, so it was not sent.';

function ruleCheck(text) {
  const t = prepare(text);
  if (THREATS.some((re) => re.test(t))) {
    return { allowed: false, action: 'block', label: 'threat', source: 'rules', reason: BLOCK_REASON };
  }
  const hit = BLOCK_RES.find(({ re }) => re.test(t));
  if (hit) return { allowed: false, action: 'block', label: hit.label, source: 'rules', reason: BLOCK_REASON };
  const words = t.split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (!MILD.has(words[i])) continue;
    const near = words.slice(Math.max(0, i - WINDOW), i + WINDOW + 1);
    if (near.some((w) => PERSON_SET.has(w))) {
      return { allowed: true, action: 'flag', label: 'insult', source: 'rules', word: words[i] };
    }
  }
  if (RUDE_PHRASES.some((re) => re.test(t))) return { allowed: true, action: 'flag', label: 'insult', source: 'rules' };
  return { allowed: true, action: 'allow', label: 'ok', source: 'rules' };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// pAbuse from the service; older services send only { label, score }.
function abuseProbability(r) {
  if (r && typeof r.pAbuse === 'number') return r.pAbuse;
  if (!r) return 0;
  return r.label === 'ok' ? 1 - Number(r.score || 0) : Number(r.score || 0);
}

// mlCheck(text, timeoutMs) -> { label, score, pAbuse }
// blockAt / flagAt: thresholds on pAbuse (0.85 / 0.6 from the validation table).
// failOpen: when the ML service is down or slow, the rules still run and the message is otherwise allowed.
function makeModerate({ mlCheck = null, blockAt = 0.85, flagAt = 0.6, timeoutMs = 800, failOpen = true, logger = console } = {}) {
  return async function moderate(text) {
    const rule = ruleCheck(text);
    if (rule.action === 'block' || !mlCheck) return rule;

    let p;
    try {
      p = abuseProbability(await withTimeout(Promise.resolve(mlCheck(text, timeoutMs)), timeoutMs));
    } catch (err) {
      logger.warn?.(`[moderation] ML check failed: ${err.message}`);
      if (!failOpen) return { allowed: false, action: 'block', label: 'unknown', source: 'ml-error', reason: 'Moderation is not available right now, try again shortly.' };
      return rule.action === 'flag' ? rule : { allowed: true, action: 'allow', label: 'unknown', source: 'ml-error' };
    }
    const score = Math.round(p * 1000) / 1000;
    if (p >= blockAt) return { allowed: false, action: 'block', label: 'abuse', score, source: 'ml', reason: BLOCK_REASON };
    if (p >= flagAt) return { allowed: true, action: 'flag', label: 'abuse', score, source: 'ml' };
    if (rule.action === 'flag') return { ...rule, score };
    return { allowed: true, action: 'allow', label: 'ok', score, source: 'ml' };
  };
}

module.exports = { normalize, phonetic, prepare, ruleCheck, makeModerate, abuseProbability, BLOCKLIST, MILD_INSULTS, THREATS };