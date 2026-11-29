# prepare_data.py  merges raw datasets into data/moderation_labeled.csv (columns: text,label)
import os
import pandas as pd
from text_norm import normalize

# (file, text column, label column, {original label: our label}). Labels not in the map are DROPPED.
SOURCES = [
    ('data/raw/dataset1.csv', 'Comments', 'Classes', {'A': 'abuse', 'NA': 'ok'}),
    ('data/raw/trip_chat_ok.csv', 'text', 'label', {'ok': 'ok'}),  # skipped until the file exists
]

def read_any(path):
    # sep=None: pandas detects comma / tab / semicolon itself.
    # keep_default_na=False: otherwise the label "NA" is read as a missing value and those rows vanish.
    for enc in ('utf-8-sig', 'cp1252'):
        try:
            df = pd.read_csv(path, encoding=enc, sep=None, engine='python', keep_default_na=False)
            df.columns = [str(c).strip() for c in df.columns]
            print(f'{path}: read as {enc}, columns {list(df.columns)}')
            return df
        except UnicodeDecodeError:
            continue
    raise ValueError(f'{path}: unknown encoding, open it in Notepad and Save As UTF-8')

frames = []
for path, tcol, lcol, mapping in SOURCES:
    if not os.path.exists(path):
        print(f'{path}: not found, skipped')
        continue
    df = read_any(path)
    missing = [c for c in (tcol, lcol) if c not in df.columns]
    if missing:
        raise KeyError(f'{path}: columns {missing} not found, file has {list(df.columns)}')
    df = df[[tcol, lcol]].rename(columns={tcol: 'text', lcol: 'label'})
    df['label'] = df['label'].astype(str).str.strip()
    print(f'{path}: labels found {df["label"].value_counts().to_dict()}')
    before = len(df)
    df['label'] = df['label'].map(mapping)
    df = df.dropna()
    print(f'{path}: kept {len(df)} of {before}')
    frames.append(df)

if not frames:
    raise SystemExit('No data loaded, check the paths in SOURCES')

df = pd.concat(frames, ignore_index=True)
df['text'] = df['text'].astype(str).str.strip()
df = df[df['text'].str.len() > 0]
df['norm'] = df['text'].map(normalize)
df = df.drop_duplicates('norm')  # the same message in train and test would inflate the scores
os.makedirs('data', exist_ok=True)
df[['text', 'label']].to_csv('data/moderation_labeled.csv', index=False, encoding='utf-8')
print(df['label'].value_counts())