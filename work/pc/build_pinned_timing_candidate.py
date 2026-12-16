from pathlib import Path
import json,os,subprocess,hashlib
root=Path(__file__).resolve().parents[2]
here=root/"outputs/nfsug-native-renderer/camera-research/pinned-live-candidate-20261215"
here.mkdir(parents=True,exist_ok=True)
archive=root/'handoff/migration-20261215'
stage=archive/'codex-staging'
ws=archive/'workspace-i-w'
old=os.environ['NFSUG_LEGACY_ROOT'].replace(chr(92),'/').rstrip('/')+'/'
def relocate(a):
 a=a.replace('\\','/')
 prefix='-I' if a.startswith('-I') else ''
 if prefix:a=a[2:]
 if a.lower().startswith((old+'2026-09-13/i-w/').lower()):
  return prefix+str(ws/a[len(old+'2026-09-13/i-w/'):])
 if a.lower().startswith(old.lower()):return prefix+str(stage/a[len(old):])
 return prefix+a
src=stage/'NFSUG-display-image-identity/live_host.c'
# Preserve the live host's window, clock, and optional warm-up behavior.
dst=here/'live_host.c'
dst.write_text(src.read_text())
report=json.loads((root/'outputs/nfsug-native-renderer/camera-research/window-fit-integration-20261215/current-timing-build.json').read_text())
cmd=[relocate(a) for a in report['command']]
cmd=[str(dst) if a.replace('\\','/').lower()==str(src).replace('\\','/').lower() else a for a in cmd]
assert str(dst) in cmd
cmd[cmd.index('-o')+1]=str(here/'NFSUG-Pinned-Timing-Candidate.exe')
cmd+=['-I'+str(src.parent)]
# Relocate historical absolute includes in diagnostic-only copies.
overlay=here/'source-overlay';overlay.mkdir(exist_ok=True)
extra=[]
for i,a in enumerate(cmd):
 p=Path(a)
 if p.suffix.lower()!='.c' or not p.is_file():continue
 content=p.read_text(encoding='utf8')
 if old not in content:continue
 target=overlay/(str(i)+'-'+p.name)
 target.write_text(content.replace(old,str(stage).replace('\\','/')+'/'))
 cmd[i]=str(target);extra.append('-I'+str(p.parent))
cmd+=extra+['-Wno-error=unused-variable']
import sys
sys.path.insert(0,str(root/'work/pc'))
from pin_scene_gpu_include import pin_scene_gpu
inc=stage/'NFSUG-display-image-identity/history_world_gpu.inc'
cmd,proof=pin_scene_gpu(cmd,inc,here/'pinned-gpu','C:/msys64/mingw64/bin/gcc.exe')
(here/'include-proof.txt').write_text(proof)
cmd.insert(0,'C:/msys64/mingw64/bin/gcc.exe')
env=dict(os.environ);env['PATH']='C:/msys64/mingw64/bin;'+env.get('PATH','')
with (here/'build.log').open('w') as log:
 subprocess.run(cmd,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=180)
(here/'build.json').write_text(json.dumps({'command':cmd,'exe_sha256':hashlib.sha256((here/'NFSUG-Pinned-Timing-Candidate.exe').read_bytes()).hexdigest(),'diagnostic_only':True},indent=2))
print('Built pinned live candidate')


