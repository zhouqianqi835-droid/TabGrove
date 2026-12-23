"""Build the unsigned Firefox add-on and the matching Mozilla reviewer archive."""
from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'extension'
# The manifest lists all modules imported by the embedded UI.
# Keep worker-only code, extension pages and static assets private.
PRIVATE_FILES = (
    'worker.js', 'tree/actions.mjs', 'tree/arrange.mjs', 'tree/openings.mjs', 'tree/guard.js',
    'sidebar/background.mjs', 'sidebar/dock.mjs', 'sidebar/preferences.mjs',
    'panel.html', 'start.js', 'style.css',
    'tree/tree.css', 'map/map.css', 'appearance/appearance.css',
    'sidebar/sidebar.css', 'shortcuts/shortcuts.css',
    'icon16.png', 'icon32.png', 'icon48.png', 'icon128.png',
)


def firefox_manifest():
    manifest = json.loads((SOURCE / 'manifest.json').read_text(encoding='utf-8'))
    for key in ('key', 'minimum_chrome_version', 'side_panel', 'externally_connectable'):
        manifest.pop(key)
    manifest['permissions'].remove('sidePanel')
    manifest['background'] = {'scripts': ['worker.js'], 'type': 'module'}
    manifest['sidebar_action'] = {
        'default_title': 'TabGrove',
        'default_panel': 'panel.html',
        'default_icon': manifest['icons'],
        'open_at_install': False,
    }
    manifest['browser_specific_settings'] = {
        'gecko': {
            'id': '{6dd86c9e-9495-4f7b-a2de-6d0561aaa4d8}',
            'strict_min_version': '142.0',
            'data_collection_permissions': {'required': ['none']},
        }
    }
    return manifest


def build():
    manifest = firefox_manifest()
    out = ROOT / 'dist'
    out.mkdir(exist_ok=True)
    target = out / f"TabGrove-{manifest['version']}-firefox.zip"
    entries = {'manifest.json': (json.dumps(manifest, indent=2) + '\n').encode()}
    public_files = manifest['web_accessible_resources'][0]['resources']
    entries.update({name: (SOURCE / name).read_bytes() for name in (*PRIVATE_FILES, *public_files)})
    required = {p.relative_to(SOURCE).as_posix() for p in SOURCE.rglob('*')
                if p.suffix in {'.mjs', '.js', '.html', '.css'}}
    missing = required.difference(entries)
    if missing:
        raise ValueError(f"Missing extension files in Firefox package: {sorted(missing)}")
    with zipfile.ZipFile(target, 'w') as archive:
        for name, data in entries.items():
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        assert all(archive.read(name) == data for name, data in entries.items())
    print(target)

    # Mozilla reviewers need the original Chromium manifest and the generator.
    source = out / f"TabGrove-{manifest['version']}-source.zip"
    with zipfile.ZipFile(source, 'w') as archive:
        for name in sorted(entries):
            archive.writestr(zipfile.ZipInfo('extension/' + name), (SOURCE / name).read_bytes(),
                             compress_type=zipfile.ZIP_DEFLATED)
        archive.writestr('tools/build_firefox.py', Path(__file__).read_bytes())
        archive.writestr('README.md', REVIEW_INSTRUCTIONS)
    print(source)


REVIEW_INSTRUCTIONS = """# Build TabGrove for Firefox desktop

Extract this archive to a writable directory on Windows, macOS or Linux.
The only dependency is Python 3.9 or newer with its standard library.
No third-party modules, browser software or network connection are required to build.

## Install Python if necessary

- Windows. Use the installer at https://www.python.org/downloads/windows/ and enable
  adding Python to PATH. Open a new terminal and run `python --version`.
- macOS. Run the installer from https://www.python.org/downloads/macos/ and
  check the installation in Terminal with `python3 --version`.
- Ubuntu or Debian. Run `sudo apt update` then `sudo apt install python3` and
  check the version with `python3 --version`.

## Reproduce the add-on

1. Open a terminal in the extracted directory containing extension/ and tools/.
2. On Windows run `python tools/build_firefox.py`. On Linux or macOS run
   `python3 tools/build_firefox.py`.
3. Compare the contents of dist/TabGrove-<version>-firefox.zip with the submission.
   The additional -source.zip is for review only.

The script converts the Chromium manifest to the Firefox manifest and copies all
other add-on files unchanged. No JavaScript or CSS is bundled or minified.
"""


if __name__ == '__main__':
    build()
