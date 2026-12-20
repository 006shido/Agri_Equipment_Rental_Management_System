"""Install the inspection service into a project-local virtual environment."""
from pathlib import Path
import os
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parents[1]
SERVICE = ROOT / "inspection"


def main():
    if sys.version_info[:2] != (3, 12):
        raise SystemExit("Use Python 3.12 to run this setup (Windows: py -3.12 inspection/setup.py).")
    environment = ROOT / ".venv-inspection"
    python = environment / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.is_file():
        print("Creating inspection virtual environment...", flush=True)
        venv.EnvBuilder(with_pip=True).create(environment)
    def run(*args):
        subprocess.run([str(python), *args], cwd=SERVICE, check=True)
    # CPU wheels also work on laptops without an NVIDIA GPU.
    run("-m", "pip", "install", "torch==2.6.0", "torchvision==0.21.0",
        "--index-url", "https://download.pytorch.org/whl/cpu")
    run("-m", "pip", "install", "-r", str(SERVICE / "requirements.txt"))
    print("Checking local weights and downloading DINOv2 (internet required once)...", flush=True)
    run("prepare_models.py")
    print("Setup complete. Windows: ./start-inspection.ps1\n"
          "macOS/Linux: .venv-inspection/bin/python inspection/app.py", flush=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"Inspection setup failed (exit {exc.returncode}). Fix the error above and rerun setup.")
