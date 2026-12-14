from playwright.sync_api import sync_playwright
from pathlib import Path
import time,sys
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
 p=br.new_page(viewport={"width":1440,"height":920},offline=True)
 errs=[]
 p.on('pageerror',lambda e: (print('ERROR',e),errs.append(e)))
 p.on('console',lambda e: print(e.type,e.text[:170]) if e.type=='error' else None)
 p.set_default_timeout(180000)
 def b(txt):return p.get_by_role('button',name=txt,exact=True).first
 def click(txt):b(txt).click(timeout=5000)
 def check():
  p.wait_for_function("document.querySelector('#content .err:not(:empty)') || document.querySelector('#content select[aria-label=Zakres]') || !document.querySelector('dialog').open")
  if p.locator('#content .err:not(:empty)').count():raise Exception(p.locator('#content').inner_text())
 def analyze(scope,n,target,budget='2',ydk='demo.ydk'):
  click('＋ Importuj YDK')
  p.locator('input[type=file]').set_input_files(ydk)
  check()
  for name,val in [('Zakres',scope),('Liczba wątków',n),('Wymagana karta na polu',target),('Budżet',budget)]:
   p.get_by_label(name,exact=True).select_option(str(val))
  if scope=='pairs':
   p.get_by_label('Metoda',exact=True).select_option('both')
   p.get_by_label('Symulacja tury 3',exact=True).select_option('now')
  click('Analizuj talię')
  p.wait_for_function("document.querySelector('#content .err') || document.querySelector('#content').textContent.includes('Otwórz wyniki')")
  print(p.locator('#content').inner_text())
  click('Otwórz wyniki')
  return p.evaluate("JSON.stringify([deck.lines,deck.coverage,deck.references])")
 def probe(t):
  p.get_by_label('Handtrap',exact=True).select_option(str(t))
  click('Przetestuj')
  check()
  print(p.locator('.inspect').last.locator('.probe').first.inner_text()[:250])
  assert not p.locator('.probe p.err').count()
 p.route('https://test.invalid/',lambda route:route.fulfill(path='studio.html',content_type='text/html'))
 p.goto('https://test.invalid/')
 print('CPU',p.evaluate('navigator.hardwareConcurrency'))
 print(p.locator('#count').inner_text())
 assert p.locator('#list button').count()==1129
 click('Test talii')
 assert p.locator('.bigrate').all_text_contents()==['92,3%','91,7%']
 assert p.locator('.tablewrap tbody tr').count()==25
 p.screenshot(path='/tmp/study09.png')
 p.get_by_label('Wynik próby',exact=True).select_option('diff')
 assert p.locator('.handslist details').count()==4
 click('Rozdania B')
 p.locator('.handslist summary').first.click()
 assert p.locator('.handslist details[open]').count()==1
 with p.expect_download() as save:
  click('Pobierz wyniki CSV')
 assert save.value.suggested_filename=='TCG-rece.csv'
 click('Przewodnik')
 assert p.locator('#view .rankcard').count()==10
 with p.expect_download() as guide:
  click('Pobierz przewodnik MD')
 assert guide.value.suggested_filename.endswith('.md')
 click('Ręce')
 click('Nowy test 5 kart')
 def option(label,value):
  p.get_by_label(label,exact=True).select_option(str(value))
 option('Wariant B','swap')
 option('Usuń kopie',14883228)
 option('Dodaj kopie',57103969)
 option('Ręce na wariant',10)
 option('Przebiegi na rękę',2)
 option('Wątki',2)
 click('Rozpocznij test')
 check()
 assert p.evaluate("studies.get(deck).rows.every(rs=>rs.length===10)")
 assert p.evaluate("studies.get(deck).decks[1].main.filter(id=>id===57103969).length===3")
 print('paired study OK')
 click('Przywróć przykład')
 click('Nowy test 5 kart')
 option('Cel na polu','field')
 option('Ręce na wariant',10)
 option('Przebiegi na rękę',2)
 click('Rozpocznij test')
 check()
 assert p.evaluate("studies.get(deck).config.goal.type==='field' && studies.get(deck).rows.length===1")
 print('single study OK')
 click('Przywróć przykład')
 click('Analiza')
 click('Strategia')
 assert p.locator('.metrics b').first.inner_text()=='8'
 click('Nowe')
 assert p.locator('#list button').count()==322
 p.locator('#query').fill('Faceless Mage + Tri-Brigade Fraktall')
 p.locator('#list button').first.click()
 assert p.evaluate("line.key==='8022d70b4db63f6b1bcb34314989-87209160'")
 click('Test 8 handtrapów')
 check()
 assert p.locator('.rankcard').count()==2
 assert p.locator('.rankrow').count()==16
 assert p.locator('.rankcard').last.inner_text().startswith('1.')
 assert 'Pierwsza różnica' in p.locator('.rankcard').last.inner_text()
 print('full ranking OK')
 p.locator('#query').fill('')
 click('Wszystkie')
 p.locator('#list button').nth(1).click()
 assert p.evaluate('line===base.lines[1]')
 click('Analiza')
 click('Sprawdź obronę pola')
 check()
 assert p.locator('.inspect').first.inner_text().count('Negacja aktywacji')==2
 print('defense OK')
 probe(14558127)
 p.screenshot(path='/tmp/analiza08.png')
 click('Synergia')
 assert p.locator('#list button').count()==151
 click('Suma')
 assert p.locator('#list button').count()==279
 click('Quiz Toon')
 assert p.locator('#list button').count()==13
 click('Odtwarzacz')
 a=analyze('all',1,84013237)
 assert p.locator('#list button').count()==16
 b2=analyze('all',min(3,p.evaluate('navigator.hardwareConcurrency')),84013237)
 assert a==b2
 click('Suma')
 print('combined',p.locator('#count').inner_text())
 p.locator('#list button').first.click()
 click('Analiza')
 click('Strategia')
 click('Symuluj następną turę')
 check()
 assert p.locator('.metrics').count()==1
 click('Test 3 handtrapów')
 check()
 assert p.locator('.rankcard').count()==3
 assert p.locator('.rankrow').count()==9
 p.screenshot(path='/tmp/rank08.png')
 print('ranking OK')
 p.locator('.rankrow').first.click()
 assert p.locator('.probe').count()==3
 probe(10045474)
 p.screenshot(path='/tmp/demo08.png')
 print('comparison',p.locator('.inspect').first.inner_text()[:300])
 assert p.locator('.probe').count()==3
 click('Odtwórz wariant')
 assert p.locator('.board').count()
 p.reload()
 p.wait_for_function("document.querySelector('#decks').options.length===3")
 print('indexedDB OK')
 a=analyze('pairs',2,84013237)
 assert p.evaluate("deck.coverage.length===104 && deck.references.length===14")
 assert p.evaluate('deck.dual && deck.lines.every(l=>l.next&&!l.next.issue)')
 print('pairs OK')
 click('Analiza')
 probe(14558127)
 if b('Odtwórz wariant').count():
  click('Odtwórz wariant')
  assert p.locator('.board').count()
 click('＋ Importuj YDK')
 p.locator('input[type=file]').set_input_files('demo.ydk')
 check()
 click('Przejdź od razu do testu 5 kart')
 option('Cel na polu',84013237)
 option('Ręce na wariant',10)
 option('Przebiegi na rękę',2)
 option('Wariant B','file')
 p.locator('input[type=file]').set_input_files('demo.ydk')
 click('Rozpocznij test')
 check()
 assert p.evaluate("deck.scope==='hands' && studies.get(deck).config.goal.id===84013237")
 assert p.evaluate("JSON.stringify(studies.get(deck).rows[0])===JSON.stringify(studies.get(deck).rows[1])")
 print('direct YDK comparison OK')
 assert not errs
 print('all OK')
 br.close()
