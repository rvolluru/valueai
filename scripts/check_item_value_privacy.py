"""Fail closed before release if the item-value confidentiality suite fails."""
from pathlib import Path
import subprocess
import sys


def main():
    root = Path(__file__).resolve().parents[1]
    commands = [
        [sys.executable, '-m', 'pytest', '-q', 'tests/test_item_value_privacy.py', 'tests/test_style_recommendations.py', 'tests/test_access_requests.py'],
        ['node', '--test', 'apps/web/src/lib/accessRequestOptions.test.mjs'],
        ['node', '--test', *[str(p.relative_to(root)) for p in sorted(
            (root / 'packages/app-client/src').glob('*.test.mjs'))]],
    ]
    for command in commands:
        subprocess.run(command, cwd=root, check=True)


if __name__ == '__main__':
    main()
