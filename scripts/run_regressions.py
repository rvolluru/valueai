"""Fail-fast deterministic release gate; provider/device acceptance is separate."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser',action='store_true')
    parser.add_argument('--postgres',action='store_true')
    parser.add_argument('--mobile',action='store_true')
    args=parser.parse_args()
    report=ROOT/'output/regression';report.mkdir(parents=True,exist_ok=True)
    commands=[
        [sys.executable,'-m','pytest','tests','--ignore=tests/devicefarm','--ignore=tests/postgres','--ignore=tests/acceptance','-q',
         '--junitxml='+str(report/'host.xml')],
        ['node','--test',*[str(p.relative_to(ROOT)) for folder in ('packages/app-client/src','apps/web/src/lib','apps/mobile/src/lib') for p in sorted((ROOT/folder).rglob('*.test.*js'))]],
        [sys.executable,'scripts/build_analysis_guide.py','--check'],
        [sys.executable,'scripts/build_docs_site.py','--check'],
        ['npm','--prefix','apps/web','run','build'],
    ]
    if args.postgres:
        if not os.environ.get('REGRESSION_POSTGRES_URL'):parser.error('--postgres requires a disposable REGRESSION_POSTGRES_URL')
        commands.append([sys.executable,'-m','pytest','tests/postgres','-q','--junitxml='+str(report/'postgres.xml')])
    if args.browser:commands.append(['npm','--prefix','apps/web','run','test:browser'])
    if args.mobile:commands.append(['npm','--prefix','apps/mobile','test'])
    for command in commands:subprocess.run(command,cwd=ROOT,check=True)

if __name__=='__main__':main()
