"""Build a native Deck tarball and Windows portable folder on Windows."""
from pathlib import Path
from zipfile import ZipFile
import os, tarfile, shutil, hashlib, io, json, urllib.request, stat
root=Path(__file__).resolve().parent
os.chdir(root)
name='Big Picture File Browser'
release=root/'release'
release.mkdir(exist_ok=True)
Path('build').mkdir(exist_ok=True)
version=json.loads(Path('package.json').read_text())['devDependencies']['electron']
electron=next(d/'node_modules/electron' for d in [root,root.parent] if (d/'node_modules/electron/dist/electron.exe').exists())
if (electron/'dist/version').read_text().strip()!=version: raise ValueError('Electron version mismatch')
linux=Path('build/electron-linux.zip')
asset=f'electron-v{version}-linux-x64.zip'
if not linux.exists():
    urllib.request.urlretrieve('https://github.com/electron/electron/releases/download/v'+version+'/'+asset,linux)
def digest(path):
    with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest() if hasattr(hashlib,'file_digest') else hashlib.sha256(stream.read()).hexdigest()
if digest(linux)!=json.loads((electron/'checksums.json').read_text())[asset]:raise ValueError('Linux download checksum mismatch')
def appfiles():
    for src in Path('app').rglob('*'):
        if not src.is_file() or src.suffix=='.map':continue
        if 'pdfjs-dist' in src.parts and src.parts[3] in ['legacy','web','types']:continue
        if src.is_symlink():raise ValueError('Unexpected link in app')
        yield src
def add(t,filename,source,size,mode):
    info=tarfile.TarInfo('BigPictureFiles/'+filename)
    info.mode=mode
    info.size=size
    t.addfile(info,source)
deck=release/'BigPictureFiles-Deck.tar.gz'
with ZipFile(linux) as z,tarfile.open(deck,'w:gz',compresslevel=3) as t:
    for entry in z.infolist():
        if entry.is_dir() or entry.filename=='resources/default_app.asar':continue
        path=entry.filename
        if path=='electron':path=name
        mode=entry.external_attr>>16
        if stat.S_ISLNK(mode): raise ValueError('Unexpected runtime link')
        with z.open(entry) as stream:add(t,path,stream,entry.file_size,0o755 if mode&0o111 else 0o644)
    for src in appfiles():
        with src.open('rb') as stream:add(t,'resources/'+src.as_posix(),stream,src.stat().st_size,0o644)
with tarfile.open(deck) as t:
    members={m.name:m for m in t}
    assert members['BigPictureFiles/'+name].mode==0o755
    assert members['BigPictureFiles/chrome_crashpad_handler'].mode==0o755
    assert t.extractfile('BigPictureFiles/'+name).read(4)==b'\x7fELF'
    for path in ('app/main.cjs','app/ui.js','app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs','app/steam-keyboard.cjs','app/encrypted.cjs','app/node_modules/7z-wasm/7zz.wasm','app/node_modules/streamarchive/lib/wasm/streamarchive.wasm'):
        assert t.extractfile('BigPictureFiles/resources/'+path).read()==Path(path).read_bytes()
print('Linux x64 archive verified',deck.stat().st_size,digest(deck),flush=True)
windows=release/'Windows'
for src in (electron/'dist').rglob('*'):
    if not src.is_file() or src.name=='default_app.asar':continue
    dest=windows/(src.relative_to(electron/'dist') if src.name!='electron.exe' else name+'.exe')
    dest.parent.mkdir(exist_ok=True,parents=True)
    if not dest.is_file() or digest(dest)!=digest(src):
        shutil.copy2(src,dest)
for src in appfiles():
    dest=windows/'resources'/src
    dest.parent.mkdir(exist_ok=True,parents=True)
    shutil.copy2(src,dest)
print('Portable Windows build ready')
