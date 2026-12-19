"""Build a Windows x64 release using locally installed, already trained assets."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]

def copy(source, target):
    source, target = Path(source), Path(target)
    if source.is_dir():
        shutil.copytree(source, target)
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)

def digest(file):
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024*1024), b''):
            h.update(block)
    return h.hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--opencv', type=Path, required=True)
    parser.add_argument('--venv', type=Path, required=True)
    parser.add_argument('--python-home', type=Path, required=True)
    parser.add_argument('--torch-home', type=Path, default=Path.home()/'.cache/torch')
    args = parser.parse_args()
    output = ROOT/'release'/'AgriRental-Windows-x64'
    if output.exists():
        raise SystemExit('Release directory exists. Move it aside before rebuilding.')
    for command, cwd in [(['npm.cmd','run','build'], ROOT), (['npm.cmd','run','build'], ROOT/'frontend')]:
        subprocess.run(command,cwd=cwd,check=True)
    print('Copying unmodified OpenCV folder and dependencies...',flush=True)
    output.mkdir(parents=True)
    copy(args.opencv,output/'opencv')
    manifest={str(p.relative_to(args.opencv)).replace('\\','/'):digest(p) for p in args.opencv.rglob('*') if p.is_file()}
    for rel, expected in manifest.items():
        if digest(output/'opencv'/rel)!=expected:
            raise RuntimeError('OpenCV copy differs: '+rel)
    (output/'opencv-original-sha256.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    copy(ROOT/'dist',output/'web')
    copy(ROOT/'frontend'/'dist',output/'operations')
    for name in ['src','supabase','node_modules']:
        copy(ROOT/'backend'/name,output/'backend'/name)
    copy(ROOT/'backend'/'package.json',output/'backend'/'package.json')
    copy(ROOT/'whatsapp-integration'/'local-demo',output/'whatsapp-integration'/'local-demo')
    # Server wrapper resolves Express from its own root.
    copy(ROOT/'backend'/'node_modules',output/'node_modules')
    copy(ROOT/'packaging'/'portable.env.example',output/'backend'/'.env.example')
    for name in ['portable-server.mjs','START.cmd','PORTABLE-README.txt']:
        copy(ROOT/'packaging'/name,output/name)
    node=Path(shutil.which('node.exe'))
    copy(node,output/'runtime'/'node'/'node.exe')
    copy(ROOT/'packaging'/'node-LICENSE',output/'runtime'/'node'/'LICENSE')
    # Copy the real Python runtime, not a venv launcher with an absolute home.
    py=output/'runtime'/'python'
    py.mkdir(parents=True)
    for item in args.python_home.iterdir():
        if item.is_file() and (item.suffix.lower() in ['.exe','.dll'] or item.name=='LICENSE.txt'):
            copy(item,py/item.name)
    copy(args.python_home/'DLLs',py/'DLLs')
    shutil.copytree(args.python_home/'Lib',py/'Lib',ignore=shutil.ignore_patterns('site-packages','__pycache__'))
    copy(args.venv/'Lib'/'site-packages',py/'Lib'/'site-packages')
    copy(args.python_home/'tcl',py/'tcl')
    copy(args.torch_home,output/'runtime'/'torch')
    env={**os.environ,'PYTHONHOME':str(py),'PYTHONPATH':'','TORCH_HOME':str(output/'runtime'/'torch'),'PYTHONDONTWRITEBYTECODE':'1','YOLO_CONFIG_DIR':str(output/'data'/'ultralytics')}
    print('Checking relocated Python, OpenCV, Torch, and cached model...',flush=True)
    subprocess.run([str(py/'python.exe'),'-I','-c',
      "import cv2,numpy,torch,torchvision,skimage,ultralytics; from pathlib import Path; h=Path(torch.hub.get_dir()); assert (h/'checkpoints/dinov2_vits14_pretrain.pth').is_file(); m=torch.hub.load(str(h/'facebookresearch_dinov2_main'),'dinov2_vits14',source='local',pretrained=True); print('Bundled runtime and DINOv2 verified')"],cwd=output/'opencv',env=env,check=True)
    print('Compressing release ZIP...',flush=True)
    archive=output.with_suffix('.zip')
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True) as bundle:
        for file in output.rglob('*'):
            if file.is_file():
                if file.name=='.env':
                    raise RuntimeError('Private .env must not be distributed')
                bundle.write(file,file.relative_to(output.parent))
    print(f'Archive: {archive}\nSize: {archive.stat().st_size/1024**3:.2f} GiB',flush=True)
    print('GitHub release asset limit: '+('PASS' if archive.stat().st_size<2*1024**3 else 'EXCEEDS 2 GiB; do not upload as one asset'),flush=True)

if __name__=='__main__':
    main()
