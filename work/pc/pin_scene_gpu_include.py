"""Pin a compositor include before compiling a scene GPU translation unit."""
from pathlib import Path
import hashlib
import shutil
import subprocess

def pin_scene_gpu(cmd, include, overlay, compiler):
    include, overlay = Path(include), Path(overlay)
    if not include.is_file():
        raise FileNotFoundError(include)
    index = next(i for i, arg in enumerate(cmd) if arg.lower().endswith('scene_gpu.c'))
    source = Path(cmd[index])
    overlay.mkdir(parents=True, exist_ok=True)
    pinned_source = overlay / 'scene_gpu.c'
    pinned_include = overlay / include.name
    shutil.copy2(source, pinned_source)
    shutil.copy2(include, pinned_include)
    result = list(cmd)
    result[index] = str(pinned_source)
    result.extend(['-I' + str(source.parent), '-I' + str(include.parent)])
    flags = [arg for arg in result if arg.startswith(('-I', '-D'))]
    probe = subprocess.run([str(compiler), *flags, '-H', '-E', str(pinned_source), '-o', 'NUL'],
                           capture_output=True, text=True)
    expected = str(pinned_include).replace('\\', '/').lower()
    matches = [line for line in probe.stderr.splitlines()
               if include.name.lower() in line.lower()]
    if probe.returncode or not any(expected in line.replace('\\', '/').lower() for line in matches):
        raise RuntimeError('Compositor include resolution failed: ' + probe.stderr[-2000:])
    digest = hashlib.sha256(pinned_include.read_bytes()).hexdigest()
    proof = 'Pinned SHA256 ' + digest + '\n' + '\n'.join(matches)
    return result, proof
