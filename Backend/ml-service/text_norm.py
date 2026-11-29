# text_norm.py  keep in sync with services/moderation.js normalize()
import re
import unicodedata

LEET = str.maketrans({'0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's'})

def normalize(text: str) -> str:
    t = unicodedata.normalize('NFKD', str(text).lower())
    t = ''.join(c for c in t if not unicodedata.combining(c)).translate(LEET)
    t = re.sub(r'\b(?:[a-z][\s._\-*]+){3,}[a-z]\b', lambda m: re.sub(r'[\s._\-*]+', '', m.group(0)), t)
    t = re.sub(r'([a-z])\1{2,}', r'\1\1', t)
    return re.sub(r'\s+', ' ', t).strip()