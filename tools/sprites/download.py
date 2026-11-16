"""固定済みの一覧を取得する。--approved-download がないと通信しない。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import urllib.request
from urllib.parse import urlparse


def checksum(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(8*1024*1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def target(entry, root):
    filename = Path(entry['file']).name
    if filename.endswith('.7z'):
        return root / 'downloads' / filename
    if entry['repo'] == 'facebook/dinov2-base':
        return root / 'dinov2-base' / filename
    if 'split_files/' in entry['file']:
        group = entry['file'].split('split_files/')[1].split('/')[0]
    elif entry['file'].split('/')[0] in ['diffusion_models','text_encoders','vae','checkpoints']:
        group = entry['file'].split('/')[0]
    elif filename.startswith('animagine'):
        group = 'checkpoints'
    else:
        raise ValueError('置き場を決められません: '+filename)
    if group not in ['diffusion_models','text_encoders','vae','checkpoints']:
        raise ValueError('不正なモデルの種類')
    return root / 'models' / group / filename


def download(entry, destination):
    expected = entry['sha256'].removeprefix('sha256:')
    if len(expected) != 64:
        raise ValueError('SHA-256 がないファイルは取得しません。')
    if destination.exists():
        if destination.stat().st_size == entry['bytes'] and checksum(destination) == expected:
            print('確認済み:', destination, flush=True)
            return
        raise ValueError('既存ファイルが一覧と違います。上書きしません: '+str(destination))
    destination.parent.mkdir(parents=True, exist_ok=True)
    partial = destination.with_name(destination.name+'.part')
    offset = partial.stat().st_size if partial.exists() else 0
    if offset > entry['bytes']:
        raise ValueError('途中のファイルが大きすぎます。')
    if offset < entry['bytes']:
        req = urllib.request.Request(entry['url'], headers={'User-Agent':'Aurora-T022/1','Range':f'bytes={offset}-'})
        with urllib.request.urlopen(req, timeout=60) as response:
            resumed = response.status == 206
            if resumed and not response.headers.get('Content-Range','').startswith(f'bytes {offset}-'):
                raise ValueError('再開位置が合いません。')
            with partial.open('ab' if resumed and offset else 'wb') as stream:
                for chunk in iter(lambda: response.read(8*1024*1024), b''):
                    stream.write(chunk)
                stream.flush()
                os.fsync(stream.fileno())
    if partial.stat().st_size != entry['bytes'] or checksum(partial) != expected:
        raise ValueError('容量または SHA-256 が違います。途中のファイルを保って停止します。')
    partial.rename(destination)
    print('取得・照合済み:', destination, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', default=str(Path(__file__).with_name('downloads.json')))
    parser.add_argument('--root', required=True)
    parser.add_argument('--groups', default='primary,backup,base')
    parser.add_argument('--approved-download', action='store_true')
    args = parser.parse_args()
    manifest = json.loads(Path(args.manifest).read_text(encoding='utf-8'))
    groups = args.groups.split(',')
    if any(x not in ['primary','backup','base'] for x in groups):
        parser.error('区分が不正です。')
    root = Path(args.root).resolve()
    selected = [x for x in manifest['files'] if x['group'] in groups]
    for entry in selected:
        if urlparse(entry['url']).hostname not in ['github.com','huggingface.co']:
            raise ValueError('一覧の配布元が不正です。')
        print(entry['file'], entry['bytes'], 'bytes ->', target(entry, root))
    if not args.approved_download:
        print('計画だけを表示しました。取得にはオーナーの了承が必要です。')
    else:
        root.mkdir(parents=True, exist_ok=True)
        remaining = sum(max(0,x['bytes']-(target(x,root).stat().st_size if target(x,root).exists() else 0)) for x in selected)
        if shutil.disk_usage(root).free < remaining + 20_000_000_000:
            raise ValueError('取得量に加えて20GBの空きを確保してください。')
        for entry in selected:
            download(entry, target(entry, root))
