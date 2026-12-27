# Beat Sheet: worker

The lab from `../docs/architecture.html`: a Python worker on Modal that does the heavy video work. It is the only piece that holds the secret keys.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
ruff check .
pytest
modal run beat_sheet_worker/app.py    # needs a Modal account; prints {"ok": true, "ffmpeg": true}
```

Secrets are set in Modal → Secrets, never in this repo. Their names are in `beat_sheet_worker/security.py` (`WORKER_SECRETS`).
