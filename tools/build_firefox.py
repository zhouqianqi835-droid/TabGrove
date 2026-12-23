"""Build a readable, unsigned Firefox package from the shared extension source."""
from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'extension'
# The manifest lists all modules imported by the embedded UI.
# Keep worker-only code, extension pages and static assets private.
PRIVATE_FILES = (
    'worker.js', 'tree/actions.mjs', 'tree/guard.js',
    'sidebar/background.mjs', 'sidebar/dock.mjs',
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
    with zipfile.ZipFile(target, 'w') as archive:
        for name, data in entries.items():
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        assert all(archive.read(name) == data for name, data in entries.items())
    print(target)


if __name__ == '__main__':
    build()
