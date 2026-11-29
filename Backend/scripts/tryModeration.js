// scripts/tryModeration.js  node scripts/tryModeration.js   (the Python service must be running on port 8001)
require('dotenv').config();
const { makeModerate } = require('../services/moderation');
const { mlCheck } = require('../services/mlClient');

const moderate = makeModerate({ mlCheck, threshold: 0.85 });
const CASES = [
  'kal subah 9 baje nikalte hain',
  'kya bakwas traffic hai aaj',
  'pagal ho gaye ho itni subah?',
  'gandum ka khet dekhne chalein',
  'gashti ki ulaad h tu',
  'g a s h t i',
  'chutiyaaa',
  'gandu teri bat kyu sunon me ?',
  'tu bohot bekar aadmi hai',
];

(async () => {
  for (const text of CASES) {
    const v = await moderate(text);
    const score = v.score === undefined ? '' : ` score=${v.score}`;
    console.log(`${v.allowed ? 'ALLOW' : 'BLOCK'}  [${v.source}${score}]  ${text}`);
  }
})();