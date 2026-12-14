from pathlib import Path
import tempfile, subprocess, os, time, urllib.request, urllib.error, json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43661'
with tempfile.TemporaryDirectory() as home:
 env={**os.environ,'TCG_HOME':home,'TCG_PORT':'43661'}
 proc=subprocess.Popen([os.environ.get('TCG_NODE','node'),'desktop.js','--no-window'],env=env)
 try:
  for i in range(100):
   if proc.poll() is not None: raise RuntimeError('start failed')
   try:
    with urllib.request.urlopen(base+'/status',timeout=1) as r:assert json.load(r)['app']=='TCG-Explorer-1'
    break
   except OSError:time.sleep(.1)
  try:
   urllib.request.urlopen(base+'/api',data=b'{}')
   raise RuntimeError('missing origin accepted')
  except urllib.error.HTTPError as e:assert e.code==403
  with sync_playwright() as pw:
   br=pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium')
   p=br.new_page(viewport={'width':1440,'height':930})
   errors=[]
   p.on('pageerror',lambda e: (print('ERROR',e),errors.append(e)))
   p.set_default_timeout(60000)
   def btn(txt):return p.get_by_role('button',name=txt,exact=True).first
   def click(txt):btn(txt).click()
   def select(title,value):p.get_by_label(title,exact=True).select_option(str(value))
   p.goto(base)
   click('Próby')
   click('Sprawdź obie kolejności')
   p.locator('.triallog').wait_for()
   assert p.locator('.trialrows button').count()==5
   assert '5 / 5' in p.locator('.trialrows button.on').inner_text()
   assert p.locator('.triallog .enemy').count()>=2
   p.screenshot(path='/tmp/pressure11.png',full_page=True)
   p.locator('.trialrows button').first.click()
   assert '3 / 5' in p.locator('.trialrows button.on').inner_text()
   click('← Cofnij')
   click('Dalej →')
   with p.expect_download() as save:click('Pobierz wyniki CSV')
   assert save.value.suggested_filename=='proby.csv'
   assert 'Droll' in Path(save.value.path()).read_text()
   for width in [390,980,1440]:
    p.set_viewport_size({'width':width,'height':930})
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
   click('Gotowe próby Toon')
   select('Filtr prób Toon','two')
   matches=p.locator('#content .trialrows button')
   assert matches.count()==2
   matches.first.click()
   assert 'Nervall' in p.locator('#summary').inner_text()
   assert p.locator('.trialresult').last.inner_text().count('2 / 2')==2
   assert '5' in p.locator('.metrics b').nth(2).inner_text()
   print('Próby OK')
   click('＋ Importuj YDK')
   p.locator('input[type=file]').set_input_files('demo.ydk')
   click('Otwórz w kolejce zadań')
   click('Przeszukaj otwarcia')
   select('Przebiegi',2);select('Symuluj turę 3',0)
   click('Dodaj do kolejki')
   p.wait_for_function("!document.querySelector('dialog').open")
   click('Wstrzymaj')
   click('Wznów')
   print('resume OK')
   p.reload()
   click('Kolejka')
   click('Otwórz linie')
   p.wait_for_function("document.querySelector('#deckinfo').textContent.includes('118')")
   print(p.locator('#deckinfo').inner_text())
   assert '118' in p.locator('#deckinfo').inner_text()
   assert p.locator('.board').count()
   click('Kolejka')
   click('Optymalizuj proporcje')
   select('Przebiegi',2);select('Budżet kontrolny',2)
   select('Ręce na wariant',10);select('Liczba zmian',4);select('Pary kontrolne',20)
   click('Dodaj do kolejki')
   p.wait_for_function("!document.querySelector('dialog').open")
   p.screenshot(path='/tmp/jobs10.png')
   click('Pokaż ranking')
   p.wait_for_function("document.querySelectorAll('.bigrate').length===2")
   print('Ranking',p.locator('.bigrate').all_text_contents())
   assert p.locator('.bigrate').count()==2
   p.screenshot(path='/tmp/rank10.png')
   with p.expect_download() as save:click('Pobierz wariant B')
   assert save.value.suggested_filename=='wariant-B.ydk'
   click('← Wróć do kolejki')
   p.on('dialog',lambda d:d.accept())
   click('Zakończ proces')
   proc.wait(timeout=10)
   assert not errors
   print('DESKTOP OK')
   br.close()
 finally:
  if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
