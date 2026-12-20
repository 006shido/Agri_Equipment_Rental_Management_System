import base64
import json
import mimetypes
import re
import threading
import time
import uuid
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

from agrivision_ai.comparison import AgriVisionComparison

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
RUNS_DIR = BASE_DIR / "runs" / "web_inspections"
DEFAULT_COMPARISON_DIR = BASE_DIR / "runs" / "comparison"
SAMPLE_BEFORE = BASE_DIR / "test_images" / "before.jpg"
SAMPLE_AFTER = BASE_DIR / "test_images" / "after.jpg"

RUNS_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)

_ENGINE = None
_ENGINE_LOCK = threading.Lock()
_INFER_LOCK = threading.Lock()


def get_engine():
    global _ENGINE
    if _ENGINE is None:
        with _ENGINE_LOCK:
            if _ENGINE is None:
                print("Initializing AgriVision AI models...")
                _ENGINE = AgriVisionComparison(load_yolo_damage=True)
                print("Models ready:", json.dumps(_ENGINE.engine_status()))
    return _ENGINE


def _sanitize_run_id(run_id: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9_-]{1,64}", run_id))


def _resolve_run_dir(run_id: str):
    if run_id == "latest_cli":
        return DEFAULT_COMPARISON_DIR if (DEFAULT_COMPARISON_DIR / "inspection_report.json").exists() else None
    if not _sanitize_run_id(run_id):
        return None
    d = (RUNS_DIR / run_id).resolve()
    if not str(d).startswith(str(RUNS_DIR.resolve())):
        return None
    return d if (d / "inspection_report.json").exists() else None


def _attach_media_urls(report: dict, run_id: str) -> dict:
    out = dict(report)
    out["run_id"] = run_id

    base_url = f"/api/media/{run_id}/"
    artifacts = report.get("artifacts") or {}
    out["artifact_urls"] = {
        k: base_url + v for k, v in artifacts.items() if isinstance(v, str)
    }

    updated_damage = []
    for item in report.get("new_damage") or []:
        c = dict(item)
        crops = item.get("crops") or {}
        c["crop_urls"] = {
            k: base_url + v for k, v in crops.items() if isinstance(v, str)
        }
        updated_damage.append(c)
    out["new_damage"] = updated_damage
    return out


def _decode_data_url(data_str: str):
    if not data_str:
        raise ValueError("Empty image data")
    if "," in data_str and data_str.startswith("data:"):
        header, b64 = data_str.split(",", 1)
        if "png" in header:
            ext = ".png"
        elif "webp" in header:
            ext = ".webp"
        else:
            ext = ".jpg"
    else:
        b64 = data_str
        ext = ".jpg"
    raw = base64.b64decode(b64)
    if len(raw) > 25 * 1024 * 1024:
        raise ValueError("Image exceeds 25 MB limit")
    return raw, ext


def _list_history():
    entries = []
    if RUNS_DIR.exists():
        dirs = sorted(
            [p for p in RUNS_DIR.iterdir() if p.is_dir() and (p / "inspection_report.json").exists()],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for d in dirs[:25]:
            try:
                data = json.loads((d / "inspection_report.json").read_text(encoding="utf-8"))
                entries.append(
                    {
                        "run_id": d.name,
                        "timestamp": data.get("created_at") or datetime.fromtimestamp(d.stat().st_mtime).isoformat(timespec="seconds"),
                        "inspection_status": data.get("inspection_status"),
                        "change_percentage": data.get("change_percentage"),
                        "damage_percentage": data.get("damage_percentage"),
                        "summary": data.get("summary", {}),
                        "before_label": data.get("before_label", Path(data.get("before_image", "before")).name),
                        "after_label": data.get("after_label", Path(data.get("after_image", "after")).name),
                        "thumb_url": f"/api/media/{d.name}/annotated_after.jpg"
                        if (d / "annotated_after.jpg").exists()
                        else f"/api/media/{d.name}/before.jpg",
                    }
                )
            except Exception:
                continue

    if (DEFAULT_COMPARISON_DIR / "inspection_report.json").exists():
        try:
            data = json.loads((DEFAULT_COMPARISON_DIR / "inspection_report.json").read_text(encoding="utf-8"))
            if "artifacts" in data:
                entries.append(
                    {
                        "run_id": "latest_cli",
                        "timestamp": datetime.fromtimestamp(
                            (DEFAULT_COMPARISON_DIR / "inspection_report.json").stat().st_mtime
                        ).isoformat(timespec="seconds"),
                        "inspection_status": data.get("inspection_status"),
                        "change_percentage": data.get("change_percentage"),
                        "damage_percentage": data.get("damage_percentage"),
                        "summary": data.get("summary", {}),
                        "before_label": Path(data.get("before_image", "before.jpg")).name,
                        "after_label": Path(data.get("after_image", "after.jpg")).name,
                        "thumb_url": "/api/media/latest_cli/annotated_after.jpg"
                        if (DEFAULT_COMPARISON_DIR / "annotated_after.jpg").exists()
                        else "/api/media/latest_cli/visual_report.jpg",
                    }
                )
        except Exception:
            pass

    return entries


class AgriVisionHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {format % args}")

    def _send_bytes(self, data: bytes, status=200, content_type="application/octet-stream", cache="no-store"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self._send_bytes(body, status=status, content_type="application/json; charset=utf-8")

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        if length > 60 * 1024 * 1024:
            raise ValueError("Payload too large")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        try:
            if path == "/api/status":
                engine = get_engine()
                self._send_json(
                    {
                        "ok": True,
                        "engine": engine.engine_status(),
                        "sample_available": SAMPLE_BEFORE.exists() and SAMPLE_AFTER.exists(),
                    }
                )
                return

            if path == "/api/sample/image/before" and SAMPLE_BEFORE.exists():
                self._send_bytes(SAMPLE_BEFORE.read_bytes(), content_type="image/jpeg", cache="public, max-age=3600")
                return

            if path == "/api/sample/image/after" and SAMPLE_AFTER.exists():
                self._send_bytes(SAMPLE_AFTER.read_bytes(), content_type="image/jpeg", cache="public, max-age=3600")
                return

            if path == "/api/history":
                self._send_json({"history": _list_history()})
                return

            if path.startswith("/api/inspections/"):
                run_id = path.split("/api/inspections/", 1)[1].strip("/")
                run_dir = _resolve_run_dir(run_id)
                if not run_dir:
                    self._send_json({"error": "Inspection not found"}, status=404)
                    return
                report = json.loads((run_dir / "inspection_report.json").read_text(encoding="utf-8"))
                self._send_json(_attach_media_urls(report, run_id))
                return

            if path.startswith("/api/media/"):
                rel = path.split("/api/media/", 1)[1]
                parts = rel.split("/", 1)
                if len(parts) != 2:
                    self._send_json({"error": "Invalid media path"}, status=400)
                    return
                run_id, file_rel = parts
                run_dir = _resolve_run_dir(run_id)
                if not run_dir:
                    self._send_json({"error": "Run not found"}, status=404)
                    return
                target = (run_dir / file_rel).resolve()
                if not str(target).startswith(str(run_dir.resolve())) or not target.is_file():
                    self._send_json({"error": "File not found"}, status=404)
                    return
                ctype, _ = mimetypes.guess_type(str(target))
                self._send_bytes(target.read_bytes(), content_type=ctype or "application/octet-stream", cache="public, max-age=3600")
                return

            # Static files
            rel_static = "index.html" if path in ("/", "") else path.lstrip("/")
            static_target = (STATIC_DIR / rel_static).resolve()
            if str(static_target).startswith(str(STATIC_DIR.resolve())) and static_target.is_file():
                ctype, _ = mimetypes.guess_type(str(static_target))
                if static_target.suffix == ".js":
                    ctype = "application/javascript; charset=utf-8"
                elif static_target.suffix == ".css":
                    ctype = "text/css; charset=utf-8"
                elif static_target.suffix == ".html":
                    ctype = "text/html; charset=utf-8"
                self._send_bytes(static_target.read_bytes(), content_type=ctype or "application/octet-stream")
                return

            self._send_json({"error": "Not found"}, status=404)
        except Exception as exc:
            self._send_json({"error": str(exc)}, status=500)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        try:
            if path == "/api/inspect":
                payload = self._read_json_body()
                options = payload.get("options") or {}
                sensitivity = options.get("sensitivity", "balanced")
                if sensitivity not in ("low", "balanced", "high"):
                    sensitivity = "balanced"
                use_dinov2 = bool(options.get("use_dinov2", True))
                ignore_dirt = bool(options.get("ignore_dirt", False))
                use_yolo_damage = bool(options.get("use_yolo_damage", False))
                enable_ecc = bool(options.get("enable_ecc", True))

                run_id = f"{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
                run_dir = RUNS_DIR / run_id
                run_dir.mkdir(parents=True, exist_ok=True)
                inputs_dir = run_dir / "inputs"
                inputs_dir.mkdir(exist_ok=True)

                if payload.get("use_sample"):
                    if not (SAMPLE_BEFORE.exists() and SAMPLE_AFTER.exists()):
                        self._send_json({"error": "Sample images not found"}, status=404)
                        return
                    before_path = SAMPLE_BEFORE
                    after_path = SAMPLE_AFTER
                    before_label = "sample_before.jpg"
                    after_label = "sample_after.jpg"
                else:
                    b_raw, b_ext = _decode_data_url(payload.get("before_b64", ""))
                    a_raw, a_ext = _decode_data_url(payload.get("after_b64", ""))
                    before_path = inputs_dir / f"before{b_ext}"
                    after_path = inputs_dir / f"after{a_ext}"
                    before_path.write_bytes(b_raw)
                    after_path.write_bytes(a_raw)
                    before_label = str(payload.get("before_name") or before_path.name)[:80]
                    after_label = str(payload.get("after_name") or after_path.name)[:80]

                engine = get_engine()
                with _INFER_LOCK:
                    report = engine.compare(
                        before_path=before_path,
                        after_path=after_path,
                        output_dir=run_dir,
                        sensitivity=sensitivity,
                        use_dinov2=use_dinov2,
                        ignore_dirt=ignore_dirt,
                        use_yolo_damage=use_yolo_damage,
                        enable_ecc=enable_ecc,
                        use_zero_dce=bool(options.get("use_zero_dce", False)),
                        use_crack_detection=bool(options.get("use_crack_detection", True)),
                    )

                report["created_at"] = datetime.now().isoformat(timespec="seconds")
                report["before_label"] = before_label
                report["after_label"] = after_label
                engine.save_report(report, run_dir)

                self._send_json(_attach_media_urls(report, run_id))
                return

            if path.startswith("/api/inspections/") and path.endswith("/review"):
                run_id = path.split("/api/inspections/", 1)[1].rsplit("/review", 1)[0].strip("/")
                run_dir = _resolve_run_dir(run_id)
                if not run_dir:
                    self._send_json({"error": "Inspection not found"}, status=404)
                    return

                payload = self._read_json_body()
                region_id = payload.get("region_id")
                decision = payload.get("decision")
                note = str(payload.get("note", ""))[:400]

                if decision not in ("confirmed_damage", "false_positive", "needs_check", "clear"):
                    self._send_json({"error": "Invalid decision"}, status=400)
                    return

                report_path = run_dir / "inspection_report.json"
                report = json.loads(report_path.read_text(encoding="utf-8"))
                updated = False
                for item in report.get("new_damage") or []:
                    if item.get("id") == region_id:
                        item["human_review"] = None if decision == "clear" else decision
                        item["human_note"] = note
                        updated = True
                        break

                if not updated:
                    self._send_json({"error": "Region not found"}, status=404)
                    return

                report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
                self._send_json({"ok": True, "report": _attach_media_urls(report, run_id)})
                return

            self._send_json({"error": "Not found"}, status=404)
        except ValueError as exc:
            self._send_json({"error": str(exc)}, status=400)
        except Exception as exc:
            self._send_json({"error": str(exc)}, status=500)


class InspectionHTTPServer(ThreadingHTTPServer):
    # On Windows address reuse can allow competing app versions on one port.
    allow_reuse_address = False


def main(host="127.0.0.1", port=8000):
    # Warm up models in the background so the UI loads instantaneously
    threading.Thread(target=get_engine, daemon=True).start()
    server = InspectionHTTPServer((host, port), AgriVisionHandler)
    print(f"\nAgriVision AI Inspection Studio running at http://{host}:{port}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="AgriVision AI Web Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    main(host=args.host, port=args.port)
