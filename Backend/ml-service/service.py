# service.py  run: uvicorn service:app --host 127.0.0.1 --port 8001
import joblib
from fastapi import FastAPI
from pydantic import BaseModel, Field
from text_norm import normalize

app = FastAPI(title='TripMate moderation')
model = joblib.load('moderation_baseline.joblib')  # loaded once at startup, not per request

class In(BaseModel):
    text: str = Field(min_length=1, max_length=1000)  # same limit as GroupMessage

@app.get('/health')
def health():
    return {'ok': True, 'labels': [str(c) for c in model.classes_]}

@app.post('/moderate')
def moderate(body: In):  # plain def (not async): sklearn is blocking, FastAPI runs it in a thread pool
    probs = model.predict_proba([normalize(body.text)])[0]
    i = int(probs.argmax())
    return {'label': str(model.classes_[i]), 'score': round(float(probs[i]), 4)}  # 'ok' = allowed