# train_baseline.py  python train_baseline.py data/moderation_labeled.csv
import sys
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from text_norm import normalize

def main(path):
    df = pd.read_csv(path).dropna(subset=['text', 'label'])
    X, y = df['text'].map(normalize), df['label'].astype(str)
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = Pipeline([
        ('tfidf', TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
        ('clf', LogisticRegression(max_iter=1000, class_weight='balanced')),
    ])
    model.fit(X_tr, y_tr)
    pred = model.predict(X_te)

    print(classification_report(y_te, pred, zero_division=0))
    print('macro-F1:', round(f1_score(y_te, pred, average='macro'), 4))
    labels = list(model.classes_)
    print('confusion matrix rows=true cols=pred', labels)
    print(confusion_matrix(y_te, pred, labels=labels))
    ok_mask = y_te.values == 'ok'
    if ok_mask.any():
        print('false positive rate on ok:', round(float((pred[ok_mask] != 'ok').mean()), 4))

    joblib.dump(model, 'moderation_baseline.joblib')
    print('saved moderation_baseline.joblib')

if __name__ == '__main__':
    main(sys.argv[1])