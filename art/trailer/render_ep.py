# Hikâye bölümleri: blender -b -P art/trailer/render_ep.py -- --ep=1..4 [--engine=…] [--frames=a-b] [--step=…] [--scale=…] [--samples=…] [--tag=…] [--resume]
import os
_d = os.path.dirname(os.path.abspath(__file__))
_s = open(os.path.join(_d, 'render.py'), encoding='utf-8').read()
__file__ = os.path.join(_d, 'render.py')
exec(compile(_s[:_s.index('def main_trailer')], __file__, 'exec'))
for _m in ('story', 'episode', 'episodes', 'ep2_gatekeeper', 'ep3_mercy', 'ep4_messenger'):
    _p = os.path.join(_d, _m + '.py')
    exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
run_episode(EPISODES[int(OPT['ep'])])
