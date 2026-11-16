"""画像の検査。重みは手元からだけ読む。閾値は Node 側で実測後に指定する。"""
import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image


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


def foreground(image, bbox):
    w, h = image.size
    return image.crop((int(bbox[0]*w), int(bbox[1]*h), int(bbox[2]*w), int(bbox[3]*h)))


def dhash(image):
    pixels = np.asarray(image.convert('L').resize((9, 8)))
    return ''.join(f'{v:02x}' for v in np.packbits(pixels[:, 1:] > pixels[:, :-1]))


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
        box, bg, occupied = geometry(image, color)
        ref_box, _, _ = geometry(reference, color)
        processor = AutoImageProcessor.from_pretrained(model_path, local_files_only=True)
        model = AutoModel.from_pretrained(model_path, local_files_only=True).eval().to('cpu')
        inputs = processor(images=[foreground(image, box), foreground(reference, ref_box)], return_tensors='pt')
        with torch.inference_mode():
            features = model(**inputs).last_hidden_state[:, 0, :]
            similarity = torch.nn.functional.cosine_similarity(features[0:1], features[1:2]).item()
        return dict(similarity=similarity, bbox=box.tolist(), bboxDelta=float(np.max(np.abs(box-ref_box))),
                    borderBackgroundRatio=bg, foregroundRatio=occupied, dhash=dhash(image),
                    observedBackground=[int(x) for x in observed], backgroundColorDelta=background_delta,
                    backgroundInferred=bool(inferred),
                    sha256=hashlib.sha256(Path(image_path).read_bytes()).hexdigest(), featureModel='dinov2-base/CLS/foreground/CPU')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ['image', 'reference', 'background', 'model']:
        parser.add_argument('--'+name, required=True)
    args = parser.parse_args()
    print(json.dumps(compare(args.image, args.reference, args.background, args.model)))
