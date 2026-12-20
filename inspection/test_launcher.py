"""Launcher regression tests; run: python -m unittest discover -s inspection -p test_launcher.py."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import unittest
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SHELL = shutil.which("powershell.exe")


@unittest.skipUnless(os.name == "nt" and SHELL, "Windows PowerShell launcher")
class LauncherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="inspection clone with spaces ")
        self.root = Path(self.temp.name)
        shutil.copy2(ROOT / "start-inspection.ps1", self.root)
        (self.root / "backend").mkdir()
        (self.root / "inspection").mkdir()
        (self.root / "inspection/app.py").write_text("# placeholder", encoding="utf-8")
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("AGRIVISION_")}
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        (self.root / "backend/.env").write_text(
            f"AGRIVISION_URL=http://127.0.0.1:{self.port}\n", encoding="utf-8")

    def tearDown(self):
        pid_file = self.root / "inspection/service.pid"
        if pid_file.exists():
            subprocess.run(["taskkill", "/PID", pid_file.read_text(), "/T", "/F"],
                           capture_output=True, check=False)
        self.temp.cleanup()

    def launch(self):
        # File handles avoid inherited capture pipes staying open in background services.
        output, errors = self.root / "launcher.out", self.root / "launcher.err"
        with output.open("w") as stdout, errors.open("w") as stderr:
            result = subprocess.run([SHELL, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                                     str(self.root / "start-inspection.ps1")], env=self.env,
                                    cwd=self.root.parent, stdout=stdout, stderr=stderr, timeout=35)
        result.stdout = output.read_text()
        result.stderr = errors.read_text()
        return result

    def test_missing_environment_explains_setup(self):
        result = self.launch()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("python inspection/setup.py", result.stderr)
        self.assertNotIn("Desktop\\Opencv", result.stderr)

    def test_dotenv_paths_custom_port_and_repeat_start(self):
        # Stand-in service verifies launcher behavior independently of ML packages.
        (self.root / "inspection/app.py").write_text('''
import argparse, json, os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
parser=argparse.ArgumentParser(); parser.add_argument('--port',type=int); args=parser.parse_args()
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body=json.dumps({'ok':True}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(body)
Path('service.pid').write_text(str(os.getpid()))
HTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
''', encoding="utf-8")
        with (self.root / "backend/.env").open("a", encoding="utf-8") as stream:
            stream.write(f'AGRIVISION_PYTHON="{sys.executable}"\nAGRIVISION_DIR="inspection"\n')
        result = self.launch()
        self.assertEqual(result.returncode, 0, result.stderr)
        with urlopen(f"http://127.0.0.1:{self.port}/api/status", timeout=5) as response:
            self.assertTrue(json.load(response)["ok"])
        pid = (self.root / "inspection/service.pid").read_text()
        result = self.launch()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("already running", result.stdout)
        self.assertEqual(pid, (self.root / "inspection/service.pid").read_text())


if __name__ == "__main__":
    unittest.main()
