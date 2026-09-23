"""Check fixture visibility and evaluator-file exclusion with bubblewrap."""
import json
from pathlib import Path
import subprocess
import tempfile

out = Path(__file__).resolve().parent
root = Path(tempfile.mkdtemp(prefix='ariadne-fs-preflight-'))
work = root / 'work'
work.mkdir()
(work / 'input.txt').write_text('fixture-visible\n')
reference = root / 'reference-answer.txt'
reference.write_text('evaluator-only\n')
args = ['bwrap', '--die-with-parent', '--unshare-user', '--unshare-pid',
        '--ro-bind', '/', '/', '--tmpfs', '/home', '--tmpfs', '/mnt',
        '--tmpfs', '/tmp', '--proc', '/proc', '--dev', '/dev',
        '--bind', str(work), '/tmp/work', '--chdir', '/tmp/work',
        '/bin/sh', '-c',
        'cat input.txt; test ! -e "$1" && test ! -e "$2" && echo EVALUATOR_HIDDEN',
        'probe', str(reference), str(out)]
result = subprocess.run(args, capture_output=True, text=True, timeout=15)
report = {'command': args, 'exit_code': result.returncode,
          'stdout': result.stdout, 'stderr': result.stderr,
          'scope': 'Filesystem mechanism only; not yet integrated with OpenCode tool execution.'}
(out / 'filesystem.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report))
