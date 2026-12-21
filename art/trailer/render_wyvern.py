# Wyvern kurtarıcı sinematiği: blender -b -P art/trailer/render_wyvern.py -- [--engine=eevee|cycles] [--frames=a-b | --list=1,2] [--step=n] [--scale=50] [--samples=48] [--tag=wy] [--resume]
# 40 sn x 60 fps = 2400 kare (1080x1920). Kareler %LOCALAPPDATA%\Temp\firstgame_trailer_tmp\<tag>\ klasörüne yazılır.
import os
_d = os.path.dirname(os.path.abspath(__file__))
_s = open(os.path.join(_d, 'render.py'), encoding='utf-8').read()
__file__ = os.path.join(_d, 'render.py')
exec(compile(_s[:_s.index('def main_trailer')], __file__, 'exec'))
for _m in ('story', 'episode', 'episodes', 'ep5_wyvern'):
    _p = os.path.join(_d, _m + '.py')
    exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
run_episode(EPISODES[5])
