"""Split release/AgriRental-Windows-x64 into GitHub-Release-safe ZIP parts (<= 1.85 GiB each)."""
import hashlib
import os
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASE_DIR = ROOT / 'release' / 'AgriRental-Windows-x64'
PARTS_DIR = ROOT / 'release' / 'github-release-assets'
PART_SIZE = int(1.85 * 1024 ** 3)  # strictly under GitHub's 2.00 GiB per-asset limit
ARCHIVE_PREFIX = 'AgriRental-Windows-x64.zip'


class SplittingWriter:
    """File-like writable stream that splits output into .001, .002, ... parts."""

    def __init__(self, out_dir: Path, prefix: str, part_size: int):
        self.out_dir = out_dir
        self.prefix = prefix
        self.part_size = part_size
        self.index = 0
        self.written_in_part = 0
        self.total_written = 0
        self.handle = None
        self.parts = []
        self._open_next()

    def _open_next(self):
        if self.handle is not None:
            self.handle.close()
        self.index += 1
        path = self.out_dir / f'{self.prefix}.{self.index:03d}'
        self.handle = path.open('wb')
        self.parts.append(path)
        self.written_in_part = 0
        print(f'Writing {path.name} ...', flush=True)

    def writable(self):
        return True

    def readable(self):
        return False

    def seekable(self):
        return False

    def tell(self):
        return self.total_written

    def write(self, data):
        view = memoryview(data)
        offset = 0
        while offset < len(view):
            remaining = self.part_size - self.written_in_part
            if remaining <= 0:
                self._open_next()
                remaining = self.part_size
            chunk = view[offset:offset + remaining]
            self.handle.write(chunk)
            n = len(chunk)
            offset += n
            self.written_in_part += n
            self.total_written += n
        return len(view)

    def flush(self):
        if self.handle is not None:
            self.handle.flush()

    def close(self):
        if self.handle is not None:
            self.handle.close()
            self.handle = None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def verify_no_secrets(base: Path):
    for p in base.rglob('*'):
        if p.is_file() and p.name == '.env':
            raise RuntimeError(f'Refusing to package private .env file: {p}')


def verify_opencv_unchanged(original_manifest_path: Path, opencv_dir: Path):
    import json
    manifest = json.loads(original_manifest_path.read_text(encoding='utf-8'))
    for rel, expected in manifest.items():
        fp = opencv_dir / rel
        if not fp.is_file():
            raise RuntimeError(f'OpenCV file missing: {rel}')
        actual = sha256_file(fp)
        if actual != expected:
            raise RuntimeError(f'OpenCV file modified: {rel}')
    print(f'OpenCV integrity verified: {len(manifest)} files match original SHA-256.', flush=True)


def main():
    if not RELEASE_DIR.is_dir():
        raise SystemExit(f'Missing release folder: {RELEASE_DIR}')

    verify_no_secrets(RELEASE_DIR)
    manifest_file = RELEASE_DIR / 'opencv-original-sha256.json'
    if manifest_file.is_file():
        verify_opencv_unchanged(manifest_file, RELEASE_DIR / 'opencv')

    # Clean old parts folder
    if PARTS_DIR.exists():
        shutil.rmtree(PARTS_DIR)
    PARTS_DIR.mkdir(parents=True, exist_ok=True)

    # Copy helper files directly into release folder before zipping
    for name in ['portable-server.mjs', 'PORTABLE-README.txt', 'START.cmd']:
        shutil.copy2(ROOT / 'packaging' / name, RELEASE_DIR / name)

    # Gather all files, using STORE for already-compressed blobs/weights for fast zipping
    store_exts = {'.pth', '.pt', '.bin', '.onnx', '.zip', '.png', '.jpg', '.jpeg', '.webp', '.gz'}
    files = sorted(p for p in RELEASE_DIR.rglob('*') if p.is_file())
    print(f'Packaging {len(files)} files from {RELEASE_DIR} ...', flush=True)

    writer = SplittingWriter(PARTS_DIR, ARCHIVE_PREFIX, PART_SIZE)
    try:
        with zipfile.ZipFile(writer, mode='w', allowZip64=True, compresslevel=4) as zf:
            for idx, file in enumerate(files, 1):
                if file.name == '.env':
                    raise RuntimeError('Private .env encountered!')
                arcname = file.relative_to(RELEASE_DIR.parent).as_posix()
                # Large Ollama blobs (sha256-*) and already-compressed binaries use ZIP_STORED
                is_blob = 'ollama-models/blobs/' in arcname
                compress = zipfile.ZIP_STORED if (is_blob or file.suffix.lower() in store_exts) else zipfile.ZIP_DEFLATED
                zf.write(file, arcname=arcname, compress_type=compress)
                if idx % 2000 == 0:
                    print(f'  {idx}/{len(files)} files ({writer.total_written / 1024**3:.2f} GiB written)...', flush=True)
    finally:
        writer.close()

    # Copy UNPACK-AND-START.cmd and README to github-release-assets/
    shutil.copy2(ROOT / 'packaging' / 'UNPACK-AND-START.cmd', PARTS_DIR / 'UNPACK-AND-START.cmd')
    shutil.copy2(ROOT / 'packaging' / 'PORTABLE-README.txt', PARTS_DIR / 'README-FIRST.txt')

    # Check GitHub limit & compute SHA256SUMS.txt
    sums_lines = []
    limit = 2 * 1024 ** 3
    for p in writer.parts:
        sz = p.stat().st_size
        if sz >= limit:
            raise RuntimeError(f'Part exceeds GitHub 2 GiB limit: {p.name} ({sz} bytes)')
        digest = sha256_file(p)
        sums_lines.append(f'{digest}  {p.name}')
        print(f'  PART: {p.name}  ({sz / 1024**3:.2f} GiB)  SHA256={digest[:12]}...', flush=True)

    (PARTS_DIR / 'SHA256SUMS.txt').write_text('\n'.join(sums_lines) + '\n', encoding='utf-8')
    total_gb = sum(p.stat().st_size for p in writer.parts) / 1024 ** 3
    print(f'\nDONE! {len(writer.parts)} parts written, total {total_gb:.2f} GiB in {PARTS_DIR}', flush=True)
    print('All parts are strictly under GitHub Releases 2.00 GiB per-asset limit.', flush=True)


if __name__ == '__main__':
    main()
