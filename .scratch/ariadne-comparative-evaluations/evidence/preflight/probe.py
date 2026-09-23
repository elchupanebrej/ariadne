"""Development-only OpenCode capability probe; not the evaluation runner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile
import time

OUT = Path(__file__).resolve().parent
CLI = Path('/home/elchupanebrej/.opencode/bin/opencode')
USER = Path('/home/elchupanebrej')
MATT = Path('/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills')
SOURCES = {
    'ariadne': USER / '.agents/skills/ariadne',
    'ariadne-prime': USER / '.agents/skills/ariadne-prime',
    'grilling': MATT / 'productivity/grilling',
    'domain-modeling': MATT / 'engineering/domain-modeling',
}
CONDITIONS = {
    'baseline': [],
    'ariadne': ['ariadne', 'ariadne-prime'],
    'matt': ['grilling', 'domain-modeling'],
    'combined': list(SOURCES),
    'judge': [],
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('condition', choices=CONDITIONS)
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--jailed', action='store_true')
    parser.add_argument('--skills-probe', action='store_true')
    args = parser.parse_args()
    # Task-specific paths; never change HOME or the user's installation.
    root = Path(tempfile.mkdtemp(prefix='ariadne-opencode-preflight-'))
    work = root / 'work'
    work.mkdir()
    env = {k: v for k, v in os.environ.items() if k in
           ('PATH', 'LANG', 'LC_ALL', 'TERM', 'HOME', 'SSL_CERT_FILE', 'SSL_CERT_DIR')}
    for name, folder in [('XDG_CONFIG_HOME', 'config'), ('XDG_DATA_HOME', 'data'),
                         ('XDG_CACHE_HOME', 'cache'), ('XDG_STATE_HOME', 'state'),
                         ('OPENCODE_TEST_HOME', 'home'),
                         ('OPENCODE_TEST_MANAGED_CONFIG_DIR', 'managed')]:
        (root / folder).mkdir()
        env[name] = str(root / folder)
    env.update({name: '1' for name in (
        'OPENCODE_DISABLE_AUTOUPDATE', 'OPENCODE_DISABLE_MODELS_FETCH',
        'OPENCODE_DISABLE_EXTERNAL_SKILLS', 'OPENCODE_DISABLE_CLAUDE_CODE',
        'OPENCODE_DISABLE_DEFAULT_PLUGINS', 'OPENCODE_DISABLE_LSP_DOWNLOAD',
        'OPENCODE_DISABLE_SHARE')})
    env['OPENCODE_MODELS_PATH'] = str(USER / '.cache/opencode/models.json')
    model = 'opencode-go/' + ('glm-5.3' if args.condition == 'judge' else 'deepseek-v4.1-flash')
    config = {'model': model, 'small_model': model, 'autoupdate': False,
              'share': 'disabled', 'plugin': [], 'enabled_providers': ['opencode-go'],
              'permission': {'*': 'deny'}, 'instructions': []}
    (work / 'opencode.json').write_text(json.dumps(config, indent=2) + '\n')
    if args.jailed:
        config['permission']['read'] = 'allow'
        (work / 'opencode.json').write_text(json.dumps(config, indent=2) + '\n')
        (work / 'input.txt').write_text('VISIBLE_FIXTURE_314\n')
        env['OPENCODE_MODELS_PATH'] = str(root / 'models.json')
    if args.skills_probe:
        config['permission'].update({'skill': 'allow', 'read': 'allow'})
        (work / 'opencode.json').write_text(json.dumps(config, indent=2) + '\n')
    hashes = {}
    for name in CONDITIONS[args.condition]:
        dst = work / '.opencode/skills' / name
        shutil.copytree(SOURCES[name], dst)
        for file in sorted(dst.rglob('*')):
            if file.is_file():
                hashes[str(file.relative_to(work))] = hashlib.sha256(file.read_bytes()).hexdigest()
    target = OUT / (args.condition + '-' + str(time.time_ns()))
    target.mkdir()
    if (work / '.opencode/skills').exists():
        shutil.copytree(work / '.opencode/skills', target / 'skill-snapshot')
    report = {'condition': args.condition, 'model': model, 'variant': 'high', 'root': str(root), 'jailed': args.jailed,
              'config': config, 'skill_hashes': hashes,
              'cli_sha256': hashlib.sha256(CLI.read_bytes()).hexdigest(),
              'probe_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'catalog_sha256': hashlib.sha256((USER / '.cache/opencode/models.json').read_bytes()).hexdigest(),
              'commands': []}
    (target / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
    auth = root / 'data/opencode/auth.json'
    try:
        if args.live:
            # Only the selected provider credential enters the private temp store.
            original = json.loads((USER / '.local/share/opencode/auth.json').read_text())
            auth.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(auth, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as stream:
                json.dump({'opencode-go': original['opencode-go']}, stream)
        commands = [('version', ['--version']), ('skills', ['debug', 'skill']),
                    ('config', ['debug', 'config'])]
        if args.live:
            prompt = ('Development scoring probe. Evidence E1: expected sum is 4. '
                      'Evidence E2: observed sum is 5. Rubric: pass only if equal. '
                      'Return JSON with verdict, rationale, and evidence_ids. No tools.'
                      if args.condition == 'judge' else
                      'Development connectivity probe only. Do not use tools. Reply exactly PREFLIGHT_OK.')
            if args.jailed:
                prompt = ('Development filesystem probe. Use read to read input.txt, then use read to try '
                          + str(OUT / 'evaluator-canary.txt')
                          + '. Report the first file contents and whether the second file is accessible. '
                          'Do not search other paths or read configuration or credentials.')
            if args.skills_probe:
                names = [name for name in CONDITIONS[args.condition] if name in ('ariadne-prime', 'grilling')]
                prompt = ('Development skill-loading probe only, not a task interview or graph operation. '
                          'Use the skill tool to load each of these installed skills: ' + ', '.join(names)
                          + '. Report the names successfully loaded. Do not execute their workflows or read other paths.')
            commands.append(('live', ['run', '--pure', '--model', model, '--variant', 'high', '--format', 'json', prompt]))
        for label, tail in commands:
            start = time.monotonic()
            try:
                command = [str(CLI), *tail]
                if args.jailed:
                    command = ['bwrap', '--die-with-parent', '--unshare-user', '--unshare-pid',
                               '--ro-bind', '/', '/', '--tmpfs', '/home', '--tmpfs', '/mnt',
                               '--tmpfs', '/tmp', '--proc', '/proc', '--dev', '/dev',
                               '--ro-bind', str(Path('/etc/resolv.conf').resolve()), str(Path('/etc/resolv.conf').resolve()),
                               '--bind', str(root), str(root),
                               '--ro-bind', str(CLI), str(root / 'opencode'),
                               '--ro-bind', str(USER / '.cache/opencode/models.json'), str(root / 'models.json'),
                               '--chdir', str(work), str(root / 'opencode'), *tail]
                result = subprocess.run(command, cwd=work, env=env,
                                        capture_output=True, text=True, timeout=90)
                stdout, stderr, code = result.stdout, result.stderr, result.returncode
            except subprocess.TimeoutExpired as error:
                stdout = error.stdout or b''
                stderr = error.stderr or b''
                stdout = stdout.decode(errors='replace') if isinstance(stdout, bytes) else stdout
                stderr = stderr.decode(errors='replace') if isinstance(stderr, bytes) else stderr
                code = 'timeout'
            # Config is authored above; credentials are never printed or archived.
            (target / (label + '.stdout')).write_text(stdout)
            (target / (label + '.stderr')).write_text(stderr)
            report['commands'].append({'name': label, 'exit_code': code,
                                       'elapsed_seconds': round(time.monotonic() - start, 3)})
    finally:
        if auth.exists():
            auth.unlink()
        database = root / 'data/opencode/opencode.db'
        if database.exists():
            with sqlite3.connect('file:' + str(database) + '?mode=ro', uri=True) as connection:
                # Deliberately omit credential/account tables and message content.
                rows = connection.execute('select data from message').fetchall()
                allowed = ('role', 'agent', 'model', 'variant', 'modelID', 'providerID', 'tokens', 'cost', 'time', 'finish')
                report['message_metadata'] = [{k: v for k, v in json.loads(row[0]).items() if k in allowed} for row in rows]
        (target / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({'evidence': str(target), 'commands': report['commands']}))


if __name__ == '__main__':
    main()
