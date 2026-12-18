"""Repackage the released 9.0.2 game for local play and desktop multiplayer."""
from pathlib import Path
import hashlib,subprocess,sys,shutil,os,plistlib,zipfile,concurrent.futures
run=lambda *args:subprocess.run([str(x) for x in args],check=True)
arch=sys.argv[1]
assert arch in ('arm64','x64')
tag='9.0.2'
cpu='arm64' if arch=='arm64' else 'amd64'
root=Path(__file__).resolve().parent
out=Path.cwd()/'build'
out.mkdir(exist_ok=True)
os.chdir(out)
name='Dig Me an Ocean'
bundle='com.emrebozan42.digmeanocean'
app=Path(name+'.app')
data=app/'Contents'
resources=data/'Resources'
fleet=resources/'fleet'
web=resources/'app'
electron='45.8.2'
cloud='2026.12.2'
runtime='10.0.16'
win=f'Dig-Me-an-Ocean-{tag}-Windows.zip'
base='https://github.com/'
targets={
  win:(base+f'emrebozan42/Dig-Me-an-Ocean/releases/download/v{tag}/{win}','ec19457bdfd7c66befc055bbfd7817596c301954cdba3308b0bb5f2433b3e14d'),
  'electron.zip':(base+f'electron/electron/releases/download/v{electron}/electron-v{electron}-darwin-{arch}.zip',
      '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e' if arch=='arm64' else '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f'),
  'runtime.tgz':(f'https://builds.dotnet.microsoft.com/dotnet/Runtime/{runtime}/dotnet-runtime-{runtime}-osx-{arch}.tar.gz',
      '33373e33c543962c02936761c1f5f0fa766896b503f878bc4b6bcb153175f1595e2788c40a9c8592bfc338cfc13080189668cc9b97dba396d8370dee1ba727f7' if arch=='arm64' else 'd0ee2807121728e01e0520f8e87c6cec3f0b450c86e6ceb41e52b73df2a02cf5f13d9845f7c2df0085ae93346710c4de12c91ddafe079d336f5ce78b9a2fa5cb'),
  'cloud.tgz':(base+f'cloudflare/cloudflared/releases/download/{cloud}/cloudflared-darwin-{cpu}.tgz',
      '9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3' if arch=='arm64' else 'f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97')}
def get(entry):
    key,(url,digest)=entry
    if not Path(key).exists():
        run('curl','--fail','-sSL','--retry','4','--max-time','160','-o',key,url)
    actual=hashlib.new('sha512' if len(digest)==128 else 'sha256',Path(key).read_bytes()).hexdigest()
    if actual!=digest:raise ValueError('download verification failed '+key)
    print('Verified',key,flush=True)
with concurrent.futures.ThreadPoolExecutor(4) as pool:list(pool.map(get,targets.items()))
run('ditto','-xk','electron.zip','.')
Path('Electron.app').rename(app)
(resources/'default_app.asar').unlink(missing_ok=True)
web.mkdir()
fleet.mkdir()
(fleet/'runtime').mkdir()
for src in ['main.cjs','room.cjs','preload.cjs','package.json']:shutil.copy2(root/src,web/src)
for src in ['Harbor.dll','Harbor.runtimeconfig.json']:shutil.copy2(root/src,fleet/src)
with zipfile.ZipFile(win) as z:
    for file in ('game.html','Cloudflare-LICENSE.txt','Beni-Oku.txt'):
        z.extract(file,fleet)
assert hashlib.sha256((fleet/'game.html').read_bytes()).hexdigest()=='a1f0384f608e655a68a4bb4ed256ad36930a362360f89294ad7c19ce0e5fa4f1'
for file in ['LICENSE','LICENSES.chromium.html']:
    if Path(file).exists():shutil.copy2(file,resources/('Electron-'+file))
run('tar','-xzf','runtime.tgz','-C',fleet/'runtime')
run('tar','-xzf','cloud.tgz','-C',fleet,'cloudflared')
for tool in [fleet/'cloudflared',fleet/'runtime/dotnet']:
    tool.chmod(0o755)
    run('file',tool)
    if subprocess.run(['codesign','--verify',str(tool)]).returncode:
        run('codesign','--force','--sign','-','--timestamp=none',tool)
run(fleet/'cloudflared','--version')
run(fleet/'runtime/dotnet','--list-runtimes')
# Generate all Finder icon sizes from the existing ship emblem.
icons=Path('Ship.iconset')
icons.mkdir()
for size in [16,32,128,256,512]:
    for mult in [1,2]:
        suffix='@2x' if mult==2 else ''
        run('sips','-z',size*mult,size*mult,root/'ship.png','--out',icons/f'icon_{size}x{size}{suffix}.png')
run('iconutil','-c','icns',icons,'-o',resources/'Ship.icns')
def plist(path,main):
    file=path/'Contents/Info.plist'
    pl=plistlib.loads(file.read_bytes())
    old=pl.get('CFBundleExecutable',path.stem)
    binaries=[f for f in (path/'Contents/MacOS').iterdir() if f.is_file()]
    if len(binaries)==1:old=binaries[0].name
    print('Bundle',path.name,old,flush=True)
    new=old.replace('Electron',name,1)
    pl.update(CFBundleDisplayName=new,CFBundleName=new,CFBundleExecutable=new,CFBundleShortVersionString=tag,CFBundleVersion=tag)
    pl['CFBundleIdentifier']=bundle if main else bundle+'.helper'+old.replace('Electron Helper','').replace(' (','.').replace(')','').replace(' ','').lower()
    pl.pop('ElectronAsarIntegrity',None)
    if main:
        print('Minimum OS in Electron',pl.get('LSMinimumSystemVersion'),flush=True)
        pl.update(CFBundleIconFile='Ship.icns',CFBundleURLTypes=[dict(CFBundleURLName=bundle+'.invite',CFBundleURLSchemes=['digmeanocean'])],
            NSMicrophoneUsageDescription='Use the microphone for voice chat with your crew.',
            NSLocalNetworkUsageDescription='Connect to the local multiplayer room and other players.',
            NSHighResolutionCapable=True,NSAppTransportSecurity={'NSAllowsLocalNetworking':True})
        for k in ('CFBundleIconName','CFBundleDocumentTypes','NSCameraUsageDescription','NSAppleEventsUsageDescription'):pl.pop(k,None)
    file.write_bytes(plistlib.dumps(pl))
    (path/'Contents/MacOS'/old).rename(path/'Contents/MacOS'/new)
    if not main:
        dest=path.with_name(new+'.app')
        path.rename(dest)
        run('codesign','--force','--sign','-','--timestamp=none',dest)
for helper in list((data/'Frameworks').glob('Electron Helper*.app')):plist(helper,False)
plist(app,True)
run('codesign','--force','--deep','--sign','-','--timestamp=none',app)
run('codesign','--verify','--strict','--deep','--verbose=2',app)
run('plutil','-lint',data/'Info.plist')
run('file',data/'MacOS'/name)
print('PASS bundle assembly and local signature verification',arch)

