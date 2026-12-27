# -*- coding: utf-8 -*-
"""Roll the AURORA PACKFLOW entry change back to the pre-change state.

Usage:
    python revert.py            # rollback
    python revert.py --check    # only report whether rollback is safe (no writes)

Targets (relative to the workspace root, two levels up from this file):
    Views/Game/Index.cshtml      <- original/Views_Game_Index.cshtml
    Views/Home/Index.cshtml      <- original/Views_Home_Index.cshtml
    wwwroot/css/pages.css        <- original/pages.css

Only files that still exactly match the delivered `current/` snapshot are overwritten;
anything else is reported and skipped unless --force is passed.
"""
import hashlib, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PAIRS = [
    (os.path.join('current', 'Views_Game_Index.cshtml'), os.path.join('original', 'Views_Game_Index.cshtml'), os.path.join('Views', 'Game', 'Index.cshtml')),
    (os.path.join('current', 'Views_Home_Index.cshtml'), os.path.join('original', 'Views_Home_Index.cshtml'), os.path.join('Views', 'Home', 'Index.cshtml')),
    (os.path.join('current', 'pages.css'), os.path.join('original', 'pages.css'), os.path.join('wwwroot', 'css', 'pages.css')),
]
force = '--force' in sys.argv
check = '--check' in sys.argv


def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        h.update(f.read())
    return h.hexdigest()


ok = True
for cur_rel, orig_rel, target_rel in PAIRS:
    cur = os.path.join(HERE, cur_rel)
    orig = os.path.join(HERE, orig_rel)
    target = os.path.join(ROOT, target_rel)
    assert os.path.isfile(cur) and os.path.isfile(orig), 'bundle incomplete: ' + cur_rel
    assert os.path.isfile(target), 'target missing: ' + target
    same = sha(target) == sha(cur)
    print(('MATCH   ' if same else 'CHANGED ') + target_rel)
    if not same and not force:
        ok = False
        continue
    if not check:
        shutil.copyfile(orig, target)
        print('  -> restored original')
print('CHECK OK' if check and ok else ('CHECK: workspace differs from delivered snapshot (use --force to override)' if check else ''))
if not ok:
    sys.exit(2 if check else 1)
