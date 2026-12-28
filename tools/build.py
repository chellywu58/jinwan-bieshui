"""把 src/ 包成一個 index.html。用法：python3 tools/build.py
   全部包進一個檔案，更新時才不會新舊檔案混在一起。--trial 另外產生不連線的試玩版。"""
import re, sys, pathlib
R = pathlib.Path(__file__).resolve().parent.parent; S = R / 'src'; read = lambda f: (S / f).read_text()
def make(online):
    h = read('index.html')
    desc = '2 到 10 人的線上派對遊戲。大家穿著睡衣在同一張大床上，玩數羊、偷布丁、搶棉被、關鬧鐘、同一個夢，最後用枕頭大戰決定誰沒睡。每個人用自己的手機玩，也可以加電腦玩家。'
    meta = f'<meta name="description" content="{desc}">\n<link rel="icon" href="icon.svg">' if online else f'<meta name="claude:search" content="今晚別睡是{desc}畫面是番茄紅的臥室和圓滾滾的動物。屬於派對小遊戲合輯。">'
    js = ['engine.js', 'art.js', 'sound.js'] + (['vendor/peerjs.min.js', 'vendor/qrcode.js'] if online else []) + ['net.js', 'app.js']
    def tag(f):
        t = read(f); assert '</script' not in t.lower(), f; return f'<script>\n{t}\n</script>'
    h = h.replace('<!--META-->', meta).replace('<!--CSS-->', '<style>\n' + read('style.css') + '</style>').replace('<!--JS-->', '\n'.join(map(tag, js)))
    for t, f in (('style', 'vendor/kit.css'), ('script', 'vendor/kit.js')): h = h.replace(f'<{t} data-kit></{t}>', f'<{t} data-kit>\n{read(f)}\n</{t}>')
    return h
(R / 'index.html').write_text(make(True)); print('index.html', (R / 'index.html').stat().st_size)
if '--trial' in sys.argv: p = pathlib.Path(sys.argv[-1]); p.write_text(make(False)); print(p)
