# pooltool fixtures

[pooltool](https://github.com/ekiefl/pooltool) is an independent physics engine, used only to generate the reference files in `tests/fixtures`. The app and its tests don't need it installed.

pooltool 1.0.1 pins a panda3d build that is missing from PyPI, so install its dependencies separately (Python 3.13):

```sh
python3.13 -m venv .venv
.venv/bin/pip install --no-deps pooltool-billiards==1.0.1
.venv/bin/pip install panda3d panda3d-gltf panda3d-simplepbr numpy "numba>=0.63" "llvmlite>=0.46" \
  scipy attrs cattrs msgpack msgpack-numpy pyyaml click pillow h5py h11 "rich<15"
.venv/bin/python tools/pooltool/single_ball.py
.venv/bin/python tools/pooltool/ball_ball.py
.venv/bin/python tools/pooltool/cushion.py
.venv/bin/python tools/pooltool/full_table.py
```

Regenerate a fixture only when its inputs change, never to make a failing test pass.
