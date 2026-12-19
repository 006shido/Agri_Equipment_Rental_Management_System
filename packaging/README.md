# GitHub Release — Full Portable Windows x64 Package

GitHub limits each **Release asset** to **2.00 GiB** (`2,147,483,648` bytes), and GitHub's ordinary **Download ZIP** source button does not include runtimes or trained models.

This full self-contained bundle includes:
- AgriRental web dashboard (`web/`), operations modules (`operations/`), and Express API (`backend/`)
- Bundled Node.js runtime
- Bundled Python 3.12 runtime + PyTorch/CUDA + OpenCV + Ultralytics + cached DINOv2 model
- **100% unmodified** `opencv/` folder (verified against `opencv-original-sha256.json`)
- Bundled offline multilingual **Whisper `small`** voice service (`runtime/speech-site-packages` + `runtime/whisper`)
- Bundled portable **Ollama** (`v0.40.25`) + **`qwen2.5-coder:7b`** model (`runtime/ollama` + `runtime/ollama-models`)

## Build the GitHub Release assets

```powershell
python packaging/build-split-release.py
```

Outputs in `release/github-release-assets/`:
- `AgriRental-Windows-x64.zip.001`, `.002`, ... (each **<= 1.85 GiB**, strictly under GitHub's 2.00 GiB limit)
- `SHA256SUMS.txt` (SHA-256 verification for every part)
- `UNPACK-AND-START.cmd` (zero-dependency Windows 10/11 unpacker + launcher using built-in PowerShell and `tar.exe`)
- `README-FIRST.txt`

## Upload to GitHub

1. Push the **source code** to GitHub (`.gitignore` already excludes `release/`, `.local/`, `.env`, `node_modules/`, and `.venv-speech/`).
2. Open your repository on GitHub -> **Releases** -> **Draft a new release** (e.g. tag `v1.0.0-portable`).
3. Drag and upload **every file** from `release/github-release-assets/` as release assets.
4. Tell users in your repo README / release notes:
   - Download **all** files from the Release into one folder.
   - Double-click `UNPACK-AND-START.cmd`.
   - Enter their Supabase PostgreSQL `DATABASE_URL` in `backend/.env` when Notepad opens on first start, save, close, and double-click `START.cmd`.

## Security & license notes

- Never commit or upload `backend/.env` or database credentials. The split builder aborts if any `.env` file exists inside the release folder.
- Review third-party redistribution licenses (Python, Node, Ollama, Qwen, Whisper, Ultralytics, DINOv2, and any sample photos in `opencv/`) before publishing publicly.
