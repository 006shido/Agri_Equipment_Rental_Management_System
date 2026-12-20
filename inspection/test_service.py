"""Real CPU smoke test: .venv-inspection/Scripts/python inspection/test_service.py."""
import json
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.request import Request, urlopen

import app


class InspectionServiceTests(unittest.TestCase):
    def test_sample_inspection_and_history(self):
        original = app.RUNS_DIR
        with tempfile.TemporaryDirectory(prefix="inspection smoke ") as directory:
            app.RUNS_DIR = Path(directory)
            server = app.InspectionHTTPServer(("127.0.0.1", 0), app.AgriVisionHandler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f"http://127.0.0.1:{server.server_port}"
            def call(path, payload=None):
                request = Request(base + path, data=json.dumps(payload).encode() if payload else None,
                                  headers={"Content-Type": "application/json"})
                with urlopen(request, timeout=180) as response:
                    return json.load(response)
            try:
                status = call("/api/status")
                self.assertTrue(status["ok"])
                self.assertTrue(status["sample_available"])
                self.assertTrue(status["engine"]["crack_detector"]["available"])
                self.assertTrue(status["engine"]["experimental_yolo_damage"]["available"])
                report = call("/api/inspect", {"use_sample": True, "options": {
                    "use_dinov2": True, "use_zero_dce": True, "use_yolo_damage": True}})
                self.assertIn("inspection_status", report)
                run_id = report["run_id"]
                self.assertEqual(call("/api/inspections/" + run_id)["run_id"], run_id)
                self.assertEqual(call("/api/history")["history"][0]["run_id"], run_id)
                self.assertTrue(report["artifact_urls"])
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=5)
                app.RUNS_DIR = original


if __name__ == "__main__":
    unittest.main()
