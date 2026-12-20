# Return inspection setup

The inspection engine, trained YOLO weights, Zero-DCE weights and sample photos
are included in this repository. It runs as a separate local Python service;
starting only the React website and Node API does not start this service.

## Windows: after cloning

Install Python 3.12, then run these commands from the project root:

```powershell
python inspection/setup.py
./start-inspection.ps1
```

Setup installs dependencies into `.venv-inspection` using CPU PyTorch, so an
NVIDIA GPU is not required. The first setup needs internet access and disk space
for Python dependencies and the DINOv2 download. Rerun setup if a download fails.
Subsequent starts use the installed environment and cached models.

Start the Node API and website as usual. In Return Inspection, click Refresh.
The service status is available at `http://127.0.0.1:8000/api/status`.
Run `./start-inspection.ps1` again after restarting your computer.

If PowerShell blocks the script, use this command for that invocation:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ./start-inspection.ps1
```

## macOS / Linux

```sh
python3.12 inspection/setup.py
.venv-inspection/bin/python inspection/app.py
```

## Optional configuration

Defaults require no inspection settings in `backend/.env`. The Windows launcher
reads the following settings from that file; process environment variables take
precedence. Relative paths are resolved against the project root.

```dotenv
AGRIVISION_DIR=inspection
AGRIVISION_PYTHON=.venv-inspection/Scripts/python.exe
AGRIVISION_URL=http://127.0.0.1:8000
```

For a different local port, set `AGRIVISION_URL` to that port in `backend/.env`
and restart the Node API. The launcher uses the URL's port too. On macOS/Linux,
pass the same `--port` to `inspection/app.py`.

Remove old paths such as `C:\Users\Abel\...` from your configuration when moving
to another computer. Launcher logs are written to `.local/inspection-*.log` and
`.local/inspection-*.error.log`.

If the website is deployed online, its Node backend must have access to a running
inspection service. `127.0.0.1` refers to the machine running the Node API.

Generated inspection history stays local and is excluded from Git. Model code
and weights retain their upstream terms; the included Zero-DCE notice is in
`agrivision_ai/zero_dce/UPSTREAM_README.md`.
