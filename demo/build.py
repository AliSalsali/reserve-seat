from pathlib import Path
from shutil import copyfile
src=Path('public')
out=Path('.sites-demo/dist')
out.mkdir(parents=True,exist_ok=True)
for file in ['Vazirmatn.woff2','OFL.txt','layout.js']:copyfile(src/file,out/file)
copyfile('demo/browser.js',out/'browser.js')
(out/'.nojekyll').touch()
(out/'style.css').write_text((src/'style.css').read_text().replace('url(/','url(./'))
(out/'index.html').write_text((src/'index.html').read_text().replace('="/','="./').replace('<header>', '<div class="note flex wrap" style="justify-content:center">دموی آزمایشی · اطلاعات فقط در همین مرورگر ذخیره می‌شود. <button id="reset" class="link">شروع دوباره</button></div><header>'))
s=(src/'app.js').read_text()
def swap(start,end,content):
 global s
 a=s.index(start);b=s.index(end,a);s=s[:a]+content+s[b:]
swap('async function api(', 'function art(', '''import { api } from './browser.js';
''')
swap('      input(\n        "رمز مدیریت"','      "<button class=btn>ورود','''      "<p>در این دمو می‌توانید رویداد بسازید و رزروهای آزمایشی همین مرورگر را بررسی کنید.</p>" +
''')
swap('          input(\n            "نام و نام خانوادگی"','          "<small>بعد','''          '<p>مهمان آزمایشی · ۰۹۰۰۰۰۰۰۰۰۰</p><input type=hidden name=phone value=09000000000>' +
''')
swap('<label class=upload>', '</button></form>', '<button class=btn>ارسال رسید آزمایشی')
swap('        const f = $("[type=file]")','        location.hash = "mine";', '''        await api("upload", {id});
''')
swap('<a href="/receipt/', '<div class="panel stack">','<div class=panel>رسید نمونه · پرداخت واقعی انجام نشده است.</div>')
swap('<label>شماره کارت مقصد','</div><br><div class="flex wrap">','<input type=hidden name=card><input type=hidden name=holder value="نمونه">')
(out/'app.js').write_text(s.replace('و فقط تصویر نمونه بفرستید','و از رسید آزمایشی استفاده کنید'))
