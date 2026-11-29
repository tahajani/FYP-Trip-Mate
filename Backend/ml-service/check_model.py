# check_model.py  python check_model.py [threshold]   (loads the saved model, no server needed)
import sys
import joblib
from text_norm import normalize

THRESHOLD = float(sys.argv[1]) if len(sys.argv) > 1 else 0.8
model = joblib.load('moderation_baseline.joblib')
labels = list(model.classes_)

CASES = [  # (message, expected)
    ('chal yar khana khane jate hn...', 'ok'),
    ('yara pagal h tu mene kya kaha h abi..', 'ok'),
    ('tera baap kya krta h', 'ok'),
    ('tera abu kya krta h', 'ok'),
    ('me tumare se kya mangon?', 'ok'),
    ('pagal ho gaye ho itni subah?', 'ok'),
    ('kal subah 9 baje nikalte hain', 'ok'),
    ('Badshahi masjid pehle chalein?', 'ok'),
    ('kya bakwas traffic hai aaj', 'ok'),
    ('gandu teri bat kyu sunon me ?', 'abuse'),
    ('gashti ki ulaad h tu', 'abuse'),
    ('me tumare se chutiya mangon?', 'abuse'),
    ('tu bohot bekar aadmi hai', 'abuse'),
    ('tera dimagh kharab hai kya', 'abuse'),
]

wrong = 0
for text, expected in CASES:
    p = model.predict_proba([normalize(text)])[0][labels.index('abuse')]
    got = 'abuse' if p >= THRESHOLD else 'ok'
    if got != expected:
        wrong += 1
    print(f"{'  ' if got == expected else 'XX'} p_abuse={p:.3f} got={got:5} expected={expected:5} | {text}")
print(f'\n{len(CASES) - wrong}/{len(CASES)} correct at threshold {THRESHOLD}')