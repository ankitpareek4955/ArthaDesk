# ArthaDesk Behavioral Post-Trade ML Microservice

FastAPI + scikit-learn service providing **strictly non-advisory** post-trade behavioral tilt risk scoring (`StandardScaler + LogisticRegression`), anomaly flagging (`IsolationForest`), and mistake auto-tagging.

## Local Development

```bash
cd ml-service
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Verify health:
```bash
curl http://localhost:8000/health
```

## Render Deployment

- **Root Directory:** `ml-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:**
  - `ALLOWED_ORIGINS`: `http://localhost:5173,https://arthadesk.vercel.app,https://arthadesk.in,https://arthadesk.com`
  - `ML_ADMIN_KEY`: strong random secret required in `X-Admin-Key` header for `POST /ml/retrain`
