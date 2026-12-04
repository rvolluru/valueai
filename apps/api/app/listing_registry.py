"""Load shared listing vocabularies from a checkout or installed distribution."""
import json
import sys
from pathlib import Path


def load_registry(name):
    source = Path(__file__).resolve().parents[3] / "packages/app-client/src" / name
    installed = Path(sys.prefix) / "share/jouft" / name
    return json.loads((source if source.is_file() else installed).read_text())
