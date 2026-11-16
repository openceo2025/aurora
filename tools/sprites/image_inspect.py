"""画像の検査。重みは手元からだけ読む。閾値は Node 側で実測後に指定する。"""
import argparse
import hashlib
import json
import os
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def background_colour(image, expected, tolerance=40):
    # Diffusion outputs may keep the requested hue while shifting RGB values.
    # Infer a uniform nearby corner colour; do not treat an unrelated colour or
    # inconsistent corners as permission to replace the requested background.
    rgb = np.asarray(image.convert('RGB'), dtype=np.float32)
    b = max(1, min(image.size)//50)
    corners = np.concatenate([rgb[:b, :b].reshape(-1, 3), rgb[:b, -b:].reshape(-1, 3),
                              rgb[-b:, :b].reshape(-1, 3), rgb[-b:, -b:].reshape(-1, 3)])
    observed = np.median(corners, axis=0)
    delta = float(np.max(np.abs(observed-expected)))
    coherent = float((np.max(np.abs(corners-observed), axis=1) <= tolerance).mean())
    inferred = coherent >= 0.95 and delta <= 128
    return observed if inferred else expected, observed, delta, inferred


def geometry(image, color, tolerance=40):
    rgb = np.asarray(image.convert('RGB'), dtype=np.float32)
    actual, _, _, _ = background_colour(image, color, tolerance)
    mask = np.max(np.abs(rgb - actual), axis=2) > tolerance
    ys, xs = np.where(mask)
    if not len(xs):
        raise ValueError('人物の外枠がありません。背景色を確認してください。')
    h, w = mask.shape
    bbox = np.array([xs.min()/w, ys.min()/h, (xs.max()+1)/w, (ys.max()+1)/h])
    border = np.zeros_like(mask)
    b = max(1, min(w, h)//50)
    border[:b, :] = border[-b:, :] = True
    border[:, :b] = border[:, -b:] = True
    return bbox, float((~mask[border]).mean()), float(mask.mean())


def subject_geometry(image, expected):
    # Segment the expected background hue family for the bounding box only.
    # A gradient may still be that family; uniformity is measured separately.
    rgb = np.asarray(image.convert('RGB'), dtype=np.float32)
    hsv = np.asarray(image.convert('HSV'), dtype=np.float32)
    target_hue = Image.new('RGB', (1, 1), tuple(int(v) for v in expected)).convert('HSV').getpixel((0, 0))[0]
    hue_delta = np.abs(hsv[:, :, 0] - target_hue)
    hue_delta = np.minimum(hue_delta, 256 - hue_delta)
    family = (hue_delta <= 32) & (hsv[:, :, 1] >= 50) & (hsv[:, :, 2] >= 40)
    h, w = family.shape
    b = max(1, min(w, h)//50)
    patches = [rgb[:b,:b], rgb[:b,-b:], rgb[-b:,:b], rgb[-b:,-b:]]
    medians = np.array([np.median(p.reshape(-1,3),axis=0) for p in patches])
    spread = float(np.max(np.ptp(medians,axis=0)))
    corner_family = np.concatenate([family[:b,:b].ravel(), family[:b,-b:].ravel(), family[-b:,:b].ravel(), family[-b:,-b:].ravel()])
    if corner_family.mean() < .95:
        box, border, occupied = geometry(image, expected)
        return box, border, occupied, False, spread
    # Remove isolated grain without changing the original image.
    mask = np.asarray(Image.fromarray((~family).astype(np.uint8)*255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))) > 0
    spread = float(np.max(np.percentile(rgb[family],95,axis=0)-np.percentile(rgb[family],5,axis=0)))
    ys, xs = np.where(mask)
    if not len(xs): raise ValueError('人物の外枠がありません。背景と人物の色を分けてください。')
    box = np.array([xs.min()/w, ys.min()/h, (xs.max()+1)/w, (ys.max()+1)/h])
    border = np.zeros_like(mask)
    border[:b,:] = border[-b:,:] = True
    border[:,:b] = border[:,-b:] = True
    observed = np.median(np.concatenate([p.reshape(-1,3) for p in patches]),axis=0)
    uniform = np.max(np.abs(rgb-observed),axis=2) <= 40
    return box, float(uniform[border].mean()), float(mask.mean()), True, spread


def foreground(image, bbox):
    w, h = image.size
    return image.crop((int(bbox[0]*w), int(bbox[1]*h), int(bbox[2]*w), int(bbox[3]*h)))


def dhash(image):
    pixels = np.asarray(image.convert('L').resize((9, 8)))
    return ''.join(f'{v:02x}' for v in np.packbits(pixels[:, 1:] > pixels[:, :-1]))


@lru_cache(maxsize=1)
def load_engine(model_path):
    from transformers import AutoImageProcessor, AutoModel
    processor = AutoImageProcessor.from_pretrained(model_path, local_files_only=True)
    model = AutoModel.from_pretrained(model_path, local_files_only=True).eval().to('cpu')
    return processor, model


def compare(image_path, reference_path, background, model_path):
    # transformers/torch はオフラインの通常試験には不要。
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    import torch
    from transformers import AutoImageProcessor, AutoModel

    if not Path(model_path).is_dir():
        raise ValueError('ローカルの DINOv2 フォルダがありません。')
    color = np.array([int(background[i:i+2], 16) for i in (1, 3, 5)])
    with Image.open(image_path) as opened, Image.open(reference_path) as ref_opened:
        image = opened.convert('RGB')
        reference = ref_opened.convert('RGB')
        _, observed, background_delta, inferred = background_colour(image, color)
        box, bg, occupied, valid, spread = subject_geometry(image, color)
        ref_box, _, _, reference_valid, _ = subject_geometry(reference, color)
        processor, model = load_engine(model_path)
        inputs = processor(images=[foreground(image, box), foreground(reference, ref_box)], return_tensors='pt')
        with torch.inference_mode():
            features = model(**inputs).last_hidden_state[:, 0, :]
            similarity = torch.nn.functional.cosine_similarity(features[0:1], features[1:2]).item()
        return dict(similarity=similarity, bbox=box.tolist(), bboxDelta=float(np.max(np.abs(box-ref_box))),
                    borderBackgroundRatio=bg, foregroundRatio=occupied, dhash=dhash(image),
                    observedBackground=[int(x) for x in observed], backgroundColorDelta=background_delta,
                    backgroundInferred=bool(inferred), geometryValid=bool(valid), referenceGeometryValid=bool(reference_valid),
                    backgroundSpread=spread, backgroundUniform=bool(valid and spread <= 40),
                    sha256=hashlib.sha256(Path(image_path).read_bytes()).hexdigest(), featureModel='dinov2-base/CLS/hue-family-foreground-v3/CPU')


if __name__ == '__main__':
    if sys.argv[1:] == ['--serve']:
        sys.stdout.reconfigure(encoding='utf-8')
        for line in sys.stdin:
            request = {}
            try:
                request = json.loads(line)
                metrics = compare(request['image'], request['reference'], request['background'], request['model'])
                result = {'id': request['id'], 'ok': True, 'metrics': metrics}
            except Exception as error:
                result = {'id': request.get('id'), 'ok': False, 'error': type(error).__name__}
            print(json.dumps(result), flush=True)
    else:
        parser = argparse.ArgumentParser()
        for name in ['image', 'reference', 'background', 'model']:
            parser.add_argument('--'+name, required=True)
        args = parser.parse_args()
        print(json.dumps(compare(args.image, args.reference, args.background, args.model)))
