AgriRental Full Portable Release — Windows x64
=================================================

This self-contained package includes:
  - AgriRental main dashboard + operations modules + Express API
  - Bundled Node.js runtime (no Node/npm install required)
  - Bundled Python 3.12 runtime with PyTorch, OpenCV, Ultralytics, DINOv2 cache
  - UNMODIFIED original opencv/ folder (verified against opencv-original-sha256.json)
  - Bundled offline multilingual Whisper "small" voice service (faster-whisper)
  - Bundled portable Ollama runtime + qwen2.5-coder:7b chat model

No extra software, runtime, or AI model downloads are required.
(Internet is only needed to connect to your Supabase PostgreSQL database.)

HOW TO RUN
----------
1. If you downloaded split parts from GitHub Releases, put ALL parts
   (AgriRental-Windows-x64.zip.001, .002, ...), SHA256SUMS.txt, and
   UNPACK-AND-START.cmd into the same writable folder (at least 25 GB free).
2. Double-click UNPACK-AND-START.cmd. It verifies checksums, extracts the
   archive using Windows built-in tar.exe, and starts AgriRental.
3. On first start, Notepad opens backend/.env. Enter your Supabase PostgreSQL
   DATABASE_URL, save, close Notepad, and run START.cmd again.
4. Keep the console window open while using http://127.0.0.1:3001.
   Close the window (or press Ctrl+C) to stop all bundled services.

IMPORTANT NOTES
---------------
- Never commit or share backend/.env after putting your database URL inside.
- Database SQL scripts and setup instructions are in backend/supabase/.
- The opencv/ folder is 100% unmodified; its original start_app.bat still points
  to the author's laptop paths. Always launch via START.cmd.
- Runtime logs are written under data/ (inspection.log, speech.log, ollama.log
  and matching .error.log files).
- Default local ports: 3001 (Web/API), 8000 (OpenCV), 3002 (Whisper), 11434 (Ollama).
- Check third-party licenses for Python, Node, Ollama, Qwen, Whisper, Ultralytics,
  and DINOv2 before redistributing publicly.
- Windows x64 only.
