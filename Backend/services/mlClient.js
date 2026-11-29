// services/mlClient.js  calls the Python moderation service. Returns { label, score } or throws.
const ML_URL = process.env.MODERATION_URL || 'http://127.0.0.1:8001';

async function mlCheck(text, timeoutMs = 800) {
  const res = await fetch(`${ML_URL}/moderate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: String(text).slice(0, 1000) }),
    signal: AbortSignal.timeout(timeoutMs), // a slow service must not freeze the chat
  });
  if (!res.ok) throw new Error(`moderation service HTTP ${res.status}`);
  return res.json();
}

module.exports = { mlCheck };