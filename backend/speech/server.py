"""Loopback-only multilingual dictation service; audio stays in memory."""
import io
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

MAX_BYTES = 6 * 1024 * 1024
MAX_SECONDS = 45
MODEL_NAME = os.environ.get('WHISPER_MODEL', 'small')
MODEL_CACHE = os.environ.get('WHISPER_CACHE') or str(Path(__file__).resolve().parents[2] / '.local' / 'whisper')
model = None
load_error = False
worker = threading.Semaphore(1)


def load_model():
    global model, load_error
    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(MODEL_NAME, device='cpu', compute_type='int8',
                             download_root=MODEL_CACHE, cpu_threads=min(4, os.cpu_count() or 2))
        print('Multilingual speech model ready: ' + MODEL_NAME, flush=True)
    except Exception as error:
        load_error = True
        print('Speech model load failed: ' + type(error).__name__, flush=True)


def decode_bounded(data):
    import av
    import numpy as np
    chunks, count = [], 0
    with av.open(io.BytesIO(data)) as container:
        if not container.streams.audio:
            raise ValueError('The recording contains no audio.')
        resampler = av.AudioResampler(format='flt', layout='mono', rate=16000)
        for frame in container.decode(audio=0):
            for sample in resampler.resample(frame):
                count += sample.samples
                if count > 16000 * MAX_SECONDS:
                    raise ValueError('Keep recordings under 45 seconds.')
                chunks.append(sample.to_ndarray().reshape(-1))
        for sample in resampler.resample(None):
            count += sample.samples
            if count > 16000 * MAX_SECONDS:
                raise ValueError('Keep recordings under 45 seconds.')
            chunks.append(sample.to_ndarray().reshape(-1))
    if count < 1600:
        raise ValueError('The recording is too short. Speak and try again.')
    return np.concatenate(chunks).astype('float32')


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # Do not log recordings, transcripts or visitor identifiers.

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path != '/health':
            return self.reply(404, {'error': 'Not found'})
        self.reply(200, {'ready': model is not None, 'failed': load_error,
                         'model': MODEL_NAME, 'languages': ['en', 'hi', 'hinglish']})

    def do_POST(self):
        if urlparse(self.path).path != '/transcribe':
            return self.reply(404, {'error': 'Not found'})
        # Browser traffic goes through Express's session/rate-limited proxy.
        if self.headers.get('Origin'):
            return self.reply(403, {'error': 'Use the application speech endpoint.'})
        if model is None:
            return self.reply(503, {'error': 'The speech model is loading. Try again shortly.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.reply(400, {'error': 'Invalid recording size.'})
        if not 0 < length <= MAX_BYTES:
            return self.reply(413, {'error': 'Recording must be smaller than 6 MB.'})
        if not worker.acquire(blocking=False):
            return self.reply(429, {'error': 'Another recording is being transcribed. Try again shortly.'})
        try:
            language = parse_qs(urlparse(self.path).query).get('language', ['auto'])[0]
            if language not in ['auto', 'en', 'hi', 'hinglish']:
                return self.reply(400, {'error': 'Choose English, Hindi or Hinglish.'})
            audio = decode_bounded(self.rfile.read(length))
            segments, info = model.transcribe(
                audio, language=None if language in ['auto', 'hinglish'] else language,
                task='transcribe', beam_size=5, vad_filter=True,
                condition_on_previous_text=False, multilingual=language in ['auto', 'hinglish'])
            text = ' '.join(s.text.strip() for s in segments).strip()
            if not text:
                return self.reply(422, {'error': 'No clear speech detected. Speak closer to the microphone and retry.'})
            self.reply(200, {'text': text, 'language': info.language, 'model': MODEL_NAME})
        except ValueError as error:
            self.reply(400, {'error': str(error)})
        except Exception:
            self.reply(422, {'error': 'Could not read that recording. Please try again.'})
        finally:
            worker.release()


if __name__ == '__main__':
    threading.Thread(target=load_model, daemon=True).start()
    port = int(os.environ.get('SPEECH_PORT', '3002'))
    print('Local speech service: http://127.0.0.1:' + str(port), flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
