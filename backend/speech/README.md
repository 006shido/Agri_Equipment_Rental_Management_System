# Local WhatsApp dictation

From the repository root, run:

```powershell
.\start-speech.ps1 -Install  # First setup: Python 3.12+ and a model download.
.\start-backend.ps1          # Starts installed speech service as well as Express.
```

The loopback Python service on port 3002 loads the multilingual Whisper `small`
model once using CPU int8. Model files are cached in `.local/whisper`, and the
Python environment is in `backend/.venv-speech`; neither is committed. Audio is
decoded and transcribed in memory, never stored in Supabase or written to disk.

In `/whatsapp`, choose Auto, English, Hindi or Hinglish, tap the microphone,
speak, and tap Stop. Recording stops automatically at 40 seconds. Text is put in
the message field for editing; the user presses Send separately. Cancel discards
the recording. The model may output Hindi words in Devanagari; Hinglish does not
promise Roman-script transliteration. Accuracy depends on speech clarity and
background noise. Use HTTPS on forwarded/hosted pages, or localhost locally,
and allow microphone access when prompted.

Express validates the guest conversation and rate-limits audio requests before
forwarding to the local service. It accepts browser WebM/Opus, MP4 and Ogg via
PyAV. Uploads are limited to 6 MB and decoded audio to 45 seconds. Only Express
needs to be exposed externally; port 3002 stays local.

The Python process accepts `WHISPER_MODEL` (default `small`) and `SPEECH_PORT`
(default `3002`) in its process environment. The Express process accepts
`SPEECH_URL` (default `http://127.0.0.1:3002`). Model changes require restarting
the speech process. When deploying Express on Render, this speech service and
Ollama must run where that backend can reach them; the visitor's `localhost`
does not refer to your laptop.

Ollama uses the existing `OLLAMA_URL` and `OLLAMA_MODEL` configuration, defaulting
to `qwen2.5-coder:7b`. `WHATSAPP_AI_TIMEOUT_MS` defaults to 45000. Questions use
current public rental tariffs; the model can normalize English, Hindi and Hinglish
booking input. The server validates normalized input and explicit user confirmation.
The model never runs SQL or independently confirms a booking. Direct menu inputs
continue working when Ollama is unavailable.

Verification:

```powershell
cd backend
npm test
.\.venv-speech\Scripts\python.exe -m unittest discover -s speech -p test_server.py -v
```
