"""Pack the already built UI with portable Node.js runtimes, without npm installation."""
import argparse,hashlib,tarfile,zipfile,stat
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('archives',type=Path,help='directory with npm pack tarballs')
p.add_argument('dest',type=Path,help='output folder')
args=p.parse_args()
args.dest.mkdir(exist_ok=True,parents=True)
hashes={'linux':'6d747cda21df616c78e9ed4f8a816cbacd25f24c1abb4d9aa26773d000e24bd9',
        'win':'e284d488d0c7ed4cac1661a5af10a034e42a112689b329f4d0e2551e868462fd'}
files="""evaluate.js deck-format.js field-pick.js board-effects.js data/lists/index.json data/lists/released-tcg.json
desktop-builtin.js deck-profile.js combo-store.js desktop-combos.js desktop-combo-check.js desktop.js desktop-lan.js desktop-images.js desktop-translate.js translate.js psct-tr.js desktop-plan.js desktop-queue.js desktop-thread.js desktop-progress.js studio-eta.js package.json studio.bundle.mjs studio.payload
studio.html cards.js tcg.js studio-analysis.js studio-lab-data.js insight-data.js data/lists/0TCG.lflist.conf
declare.js manual-data.js hand-data.js step-notes.js psct.js data/tcg/released.json
docs/ui-ux/atak.png docs/ui-ux/atak-lp.png
README.md NOTICE.txt COPYING LICENSE-Node.txt START.txt demo.ydk toon.ydk""".split()
files.extend(str(f) for f in sorted(Path('data/db').glob('*.cdb')))
# Listy punktów Genesys do optymalizacji talii (desktop-plan.js).
files.extend(str(f) for f in sorted(Path('data/lists/genesys').glob('*')) if f.is_file())
# Tłumaczenie talii (translate.js): słownik, prompty i przykłady few-shot.
files.extend(str(f) for f in sorted(Path('data/i18n').glob('*')) if f.is_file())
# desktop-plan imports the engine enums via declare.js outside the browser bundle.
engine=Path('node_modules/ocgcore-wasm')
files.extend([str(engine/'package.json'),str(engine/'LICENSE.md')])
files.extend(str(f) for f in sorted((engine/'dist').glob('*.js')))
version='1.8.0'
for key,digest in hashes.items():
 archive=args.archives/f'node-{key}-x64-24.22.3.tgz'
 if hashlib.sha256(archive.read_bytes()).hexdigest()!=digest:raise ValueError('Check Node.js tarball')
 windows=key=='win'
 suffix='Windows' if windows else 'Linux'
 target=args.dest/f'Duel-Atelier-{version}-{suffix}-x64.zip'
 runtime='node.exe' if windows else 'node'
 with tarfile.open(archive) as packed,zipfile.ZipFile(target,'w') as z:
  def put(name,data):
   info=zipfile.ZipInfo(f'Duel-Atelier-{version}/'+name)
   info.create_system=3
   mode=0o755 if name in ['Start.sh','node','node.exe'] else 0o644
   info.external_attr=(stat.S_IFREG|mode)<<16
   z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=5)
  for f in files:put(f,Path(f).read_bytes())
  if windows:put('Start.cmd',Path('Start.cmd').read_text().replace('\n','\r\n').encode())
  else:put('Start.sh',Path('Start.sh').read_bytes())
  put(runtime,packed.extractfile('package/bin/'+runtime).read())
 print(target,hashlib.sha256(target.read_bytes()).hexdigest())
