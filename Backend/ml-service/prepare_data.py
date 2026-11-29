# prepare_data.py  merges raw datasets into data/moderation_labeled.csv (columns: text,label,lang)
import os
import pandas as pd
from text_norm import normalize

def davidson_label(df):
    # class: 0 hate, 1 offensive, 2 neither
    c = pd.to_numeric(df['class'], errors='coerce')
    return c.map({0: 'abuse', 1: 'abuse', 2: 'ok'})

def jigsaw_label(df):
    cols = ['toxic', 'severe_toxic', 'obscene', 'threat', 'insult', 'identity_hate']
    bad = df[cols].apply(pd.to_numeric, errors='coerce').fillna(0).max(axis=1) > 0
    return bad.map({True: 'abuse', False: 'ok'})

# One dict per file. Use 'label' + 'map' OR 'label_fn'. max_rows = balanced sample (half ok, half abuse).
SOURCES = [
    dict(path='data/raw/dataset1.csv', text='Comments', label='Classes', map={'A': 'abuse', 'NA': 'ok'}, lang='ds1'),
    dict(path='data/raw/dataset2.csv', text='comment', label='label', map={'H': 'abuse', 'O': 'ok'}, lang='ds2'),
    dict(path='data/raw/dataset3.csv', text='comment', label='label', map={'TRUE': 'abuse', 'FALSE': 'ok'}, lang='ds3', max_rows=10000),
    dict(path='data/raw/trip_chat_ok.csv', text='text', label='label', map={'OK': 'ok'}, lang='trip'),
]

def read_any(path, sep=None):
    # sep=None: detect comma/tab itself (slower). keep_default_na=False: label "NA" must not become NaN.
    engine = 'python' if sep is None else 'c'
    for enc in ('utf-8-sig', 'cp1252'):
        try:
            df = pd.read_csv(path, encoding=enc, sep=sep, engine=engine, keep_default_na=False)
            df.columns = [str(c).strip() for c in df.columns]
            print(f'{path}: read as {enc}, columns {list(df.columns)}')
            return df
        except UnicodeDecodeError:
            continue
    raise ValueError(f'{path}: unknown encoding, open it in Notepad and Save As UTF-8')

def balanced_sample(df, max_rows):
    per = max_rows // df['label'].nunique()
    parts = [g.sample(min(len(g), per), random_state=42) for _, g in df.groupby('label')]
    return pd.concat(parts)

frames = []
for s in SOURCES:
    path = s['path']
    if not os.path.exists(path):
        print(f'{path}: not found, skipped')
        continue
    raw = read_any(path, s.get('sep'))
    if s['text'] not in raw.columns:
        raise KeyError(f"{path}: text column '{s['text']}' not found, file has {list(raw.columns)}")
    if 'label_fn' in s:
        labels = s['label_fn'](raw)
    else:
        if s['label'] not in raw.columns:
            raise KeyError(f"{path}: label column '{s['label']}' not found, file has {list(raw.columns)}")
        orig = raw[s['label']].astype(str).str.strip().str.upper()
        print(f'{path}: labels found {orig.value_counts().to_dict()}')
        labels = orig.map(s['map'])
    df = pd.DataFrame({'text': raw[s['text']].astype(str).str.strip(), 'label': labels}).dropna()
    df = df[df['text'].str.len() > 0]
    before = len(df)
    if s.get('max_rows') and len(df) > s['max_rows']:
        df = balanced_sample(df, s['max_rows'])
    df['lang'] = s['lang']
    print(f"{path}: kept {len(df)} (of {before} usable) {df['label'].value_counts().to_dict()}")
    frames.append(df)

if not frames:
    raise SystemExit('No data loaded, check the paths in SOURCES')

df = pd.concat(frames, ignore_index=True)
df['norm'] = df['text'].map(normalize)
df = df.drop_duplicates('norm')  # the same message in train and test would inflate the scores
os.makedirs('data', exist_ok=True)
df[['text', 'label', 'lang']].to_csv('data/moderation_labeled.csv', index=False, encoding='utf-8')
print(pd.crosstab(df['lang'], df['label'], margins=True))