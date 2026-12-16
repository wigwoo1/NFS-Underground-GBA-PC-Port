from pathlib import Path
import hashlib,json,os,subprocess
root=Path(__file__).resolve().parents[2]
checkpoint=root/'outputs/nfsug-native-renderer/camera-research/geometry-buffer-20261215'
source=root/'work/pc/camera/native_geometry_sources.c'
receipt=json.loads((checkpoint/'source-receipt.json').read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(source)==receipt['candidate_sha256']
build=json.loads((checkpoint/'live-build.json').read_text())['original']
old=str(checkpoint/'original_audit.c')
cmd=build['command'][:];assert cmd.count(old)==1
cmd=[str(source) if x==old else x for x in cmd]
dll=checkpoint/'capture-integrated.dll';cmd[cmd.index('-o')+1]=str(dll)
env=dict(os.environ);env['PATH']='C:/msys64/mingw64/bin;'+env.get('PATH','')
with (checkpoint/'integrated-build.log').open('w') as log:
 subprocess.run(cmd,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=240)
out=dict(result='BUILT_DIAGNOSTIC',command=cmd,source_sha256=sha(source),core_sha256=sha(dll),shipping_changed=False)
(checkpoint/'integrated-build.json').write_text(json.dumps(out,indent=2));print(out['result'],out['core_sha256'])
