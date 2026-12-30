"""Stage a private, relocatable interpreter and browser in the Tauri resource tree."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
target = root / "src-tauri/runtime"
if target.exists():
    raise SystemExit("Move the previous src-tauri/runtime directory before rebuilding the runtime.")
windows = sys.platform == "win32"
with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
    stage = Path(tmp)
    subprocess.run(["uv", "python", "install", "3.13.18", "--no-bin", "--install-dir", tmp], check=True)
    source = next(stage.glob("cpython-3.13.18-*"))
    runtime = target if windows else stage / "runtime"
    shutil.copytree(source, runtime, ignore_dangling_symlinks=True)
    python = runtime / ("python.exe" if windows else "bin/python3.13")
    subprocess.run(["uv", "pip", "install", "--python", python, "--break-system-packages",
                    "--link-mode", "copy", "--only-binary", ":all:", "-r", root/"packaging/runtime.lock"], check=True)
    env = dict(os.environ, PLAYWRIGHT_BROWSERS_PATH=str(runtime/"browsers"), PYTHONDONTWRITEBYTECODE="1")
    subprocess.run([python, "-I", "-m", "playwright", "install", "chromium", "--only-shell"], env=env, check=True)
    shutil.rmtree(runtime/"browsers/.links", ignore_errors=True)
    for cache in list(runtime.rglob("__pycache__")):
        shutil.rmtree(cache, ignore_errors=True)
    if not windows:
        for item in (runtime/"bin").iterdir():
            if item.name != python.name:
                item.unlink()
    if not windows:
        runtime.rename(target)
config = {"bundle":{"resources":{"runtime/":"runtime/"}}}
if sys.platform == "linux":
    config["bundle"]["linux"]={"deb":{"depends":["libwebkit2gtk-4.1-0","libgtk-3-0","libnss3",
        "libatk-bridge2.0-0","libxkbcommon0","libgbm1","libasound2t64 | libasound2","libxcomposite1",
        "libxdamage1","libxrandr2","libxfixes3","libcups2t64 | libcups2","libnspr4","libdrm2"]}}
(target.parent/"runtime.json").write_text(json.dumps(config))
