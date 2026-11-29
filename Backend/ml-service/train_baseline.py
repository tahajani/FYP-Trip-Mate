# train_baseline.py  python train_baseline.py data/moderation_labeled.csv [--word]
import sys
import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline
from text_norm import normalize

THRESHOLDS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9]

def build_model(use_word):
    char = TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)
    if use_word:
        word = TfidfVectorizer(analyzer='word', ngram_range=(1, 2), min_df=2, sublinear_tf=True,
                               token_pattern=r'(?u)\b\w+\b')  # keeps 1-letter Roman Urdu words like "h"
        feats = FeatureUnion([('char', char), ('word', word)])
    else:
        feats = char
    return Pipeline([('tfidf', feats), ('clf', LogisticRegression(max_iter=2000, class_weight='balanced'))])

def rates(block, is_abuse):
    rec = block[is_abuse].mean() if is_abuse.any() else float('nan')
    fpr = block[~is_abuse].mean() if (~is_abuse).any() else float('nan')
    return rec, fpr

def main(path, use_word):
    df = pd.read_csv(path, keep_default_na=False)
    df = df[(df['text'] != '') & (df['label'] != '')]
    if 'lang' not in df.columns:
        df['lang'] = 'unknown'
    X, y = df['text'].map(normalize), df['label'].astype(str)
    strata = y + '|' + df['lang']  # every dataset is split 80/20 on its own
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42, stratify=strata)

    print('features:', 'char + word' if use_word else 'char only')
    model = build_model(use_word)
    model.fit(X_tr, y_tr)
    pred = model.predict(X_te)

    print(classification_report(y_te, pred, zero_division=0))
    print('macro-F1 (all):', round(f1_score(y_te, pred, average='macro'), 4))
    labels = list(model.classes_)
    print('confusion matrix rows=true cols=pred', labels)
    print(confusion_matrix(y_te, pred, labels=labels))

    lang_te = df.loc[X_te.index, 'lang'].values
    for lang in sorted(set(lang_te)):
        m = lang_te == lang
        if y_te[m].nunique() > 1:
            print(f'macro-F1 [{lang}] n={m.sum()}:', round(f1_score(y_te[m], pred[m], average='macro'), 4))
        else:
            print(f'[{lang}] n={m.sum()} only one class, share predicted ok: {(pred[m] == "ok").mean():.3f}')

    # threshold tables: block when P(abuse) >= t. recall = abuse caught, fpr = normal messages blocked.
    p_abuse = model.predict_proba(X_te)[:, labels.index('abuse')]
    is_abuse = y_te.values == 'abuse'
    groups = [('all', np.ones(len(y_te), bool))] + [(l, lang_te == l) for l in sorted(set(lang_te))]
    print('\nthreshold ' + ' '.join(f'{name:>13}' for name, _ in groups))
    print('          ' + ' '.join(f'{"rec / fpr":>13}' for _ in groups))
    for t in THRESHOLDS:
        cells = []
        for _, m in groups:
            rec, fpr = rates(p_abuse[m] >= t, is_abuse[m])
            cells.append(f'{rec:5.3f} / {fpr:5.3f}')
        print(f'{t:9.2f} ' + ' '.join(f'{c:>13}' for c in cells))

    joblib.dump(model, 'moderation_baseline.joblib')
    print('saved moderation_baseline.joblib')

if __name__ == '__main__':
    main(sys.argv[1], '--word' in sys.argv)