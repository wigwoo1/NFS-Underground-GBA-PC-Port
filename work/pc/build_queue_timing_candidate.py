"""Opt-in development build. Requires relocated core and pinned timing build receipts.
Does not replace any player package or change audio, timing or camera policy.
"""
from pathlib import Path
import os, subprocess, json, hashlib
root=Path(__file__).resolve().parents[2]
here=root/'outputs/nfsug-native-renderer/camera-research/queue-timing-candidate-20261215'
here.mkdir(exist_ok=True)

archive=root/'handoff/migration-20261215'
stage=archive/'codex-staging'
src=stage/'NFSUG-clean-rotation-fix/core-source/camera/world_trace.h'
helper=root/'work/pc/camera/owned_rom_copy.inc'
cmd=json.loads((archive/'relocated-build.json').read_text())['command']
observer=stage/'NFSUG-arm-dispatch-filter/observer.c'
assert str(observer) in cmd
anchor='static int native_read_owned(unsigned address,void*out,unsigned bytes){\n if(!validmem(address,bytes))return 0;'
text=src.read_text()
assert text.count(anchor)==1
audit=r'''
#ifdef NF_VERIFY_ROM_COPY
static unsigned long long nfc_calls,nfc_bytes,nfc_mismatch;
static void nf_copy_report(void){
 const char *path=getenv("NF_ROM_COPY_REPORT");
 FILE *f=path?fopen(path,"w"):NULL;
 if(f){fprintf(f,"%llu %llu %llu\n",nfc_calls,nfc_bytes,nfc_mismatch);fclose(f);}
}
static void nf_verify_rom_copy(unsigned address,const uint8_t *src,unsigned bytes){
 if(!nfc_calls)atexit(nf_copy_report);
 nfc_calls++;nfc_bytes+=bytes;
 for(unsigned j=0;j<bytes;j++)if(src[j]!=c->busRead8(c,address+j))nfc_mismatch++;
}
#endif
'''
(here/'world_trace.h').write_text(text.replace(anchor,audit+anchor+'\n#include "'+helper.as_posix()+'"'))
obs=observer.read_text()
assert obs.count('#include "camera/world_trace.h"')==1
(here/'observer.c').write_text(obs.replace('#include "camera/world_trace.h"','#include "world_trace.h"'))
cmd[cmd.index(str(observer))]=str(here/'observer.c')
cmd.extend(['-I'+str(observer.parent),'-I'+str(src.parent)])
env=dict(os.environ);env['PATH']='C:/msys64/mingw64/bin;'+env['PATH']
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
for mode in ('fast',):
 args=cmd.copy()
 if mode=='audit':args.append('-DNF_VERIFY_ROM_COPY')
 dll=here/(mode+'.dll');args[args.index('-o')+1]=str(dll)
 with (here/(mode+'.log')).open('w') as log:
  rc=subprocess.run(args,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=200).returncode
 if rc:raise SystemExit((here/(mode+'.log')).read_text()[:1300])
 (here/(mode+'.json')).write_text(json.dumps(dict(command=args,sha256=sha(dll),original=sha(src),helper=sha(helper)),indent=2))
 print(mode,sha(dll),flush=True)

p=here
src=stage/'NFSUG-delivery-timing-trace/async_preparation.h'
def once(text,a,b):
 if text.count(a)!=1: raise ValueError('Unexpected host include layout')
 return text.replace(a,b)
base=p.parent/'pinned-live-candidate-20261215'
cmd=json.loads((base/'build.json').read_text())['command']
assert sha(base/'pinned-gpu/history_world_gpu.inc')==sha(stage/'NFSUG-display-image-identity/history_world_gpu.inc')
host=next(Path(x) for x in cmd if x.endswith('live_host.c'))
overlay=p/'release_host.c'
overlay.write_text(once(host.read_text(),src.as_posix(),(root/'work/pc/async_release.h').as_posix()))
cmd[cmd.index(str(host))]=str(overlay)
cmd+=['-I'+str(host.parent),'-I'+str(src.parent)]
exe=p/'release.exe';cmd[cmd.index('-o')+1]=str(exe)
env=dict(os.environ);env['PATH']='C:/msys64/mingw64/bin;'+env['PATH']
with (p/'release-build.log').open('w') as f:
 rc=subprocess.run(cmd,env=env,stdout=f,stderr=subprocess.STDOUT,timeout=180).returncode
if rc:raise SystemExit((p/'release-build.log').read_text()[:800])
sha=lambda x:hashlib.sha256(x.read_bytes()).hexdigest()
(p/'release-build.json').write_text(json.dumps(dict(command=cmd,exe_sha256=sha(exe),overlay=sha(overlay),async_sha256=sha(root/'work/pc/async_release.h')),indent=2))
print(sha(exe))
