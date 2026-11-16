// 自作の API 形式。公式例のノード名・設定を確認し、標準ノードだけで組む。
import { atomicJson } from './pipeline.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), 'workflows');
function graph() {
  const nodes = {};
  const add = (class_type, inputs) => { const key = String(Object.keys(nodes).length + 1); nodes[key] = { class_type, inputs }; return [key, 0]; };
  return { nodes, add };
}
function flux(edit, referenceCount = 4) {
  const { nodes, add } = graph();
  const model = add('UNETLoader', { unet_name: 'flux-2-klein-4b.safetensors', weight_dtype: 'default' });
  const clip = add('CLIPLoader', { clip_name: 'qwen_3_4b.safetensors', type: 'flux2', device: 'default' });
  const vae = add('VAELoader', { vae_name: 'flux2-vae.safetensors' });
  let positive = add('CLIPTextEncode', { clip, text: '{{prompt}}' });
  let negative = add('ConditioningZeroOut', { conditioning: positive });
  if (edit) for (let i = 0; i < referenceCount; i++) {
    const image = add('LoadImage', { image: `{{ref${i}}}` });
    const sized = add('ImageScaleToTotalPixels', { image, upscale_method: 'lanczos', megapixels: 0.25, resolution_steps: 1 });
    const latent = add('VAEEncode', { pixels: sized, vae });
    positive = add('ReferenceLatent', { conditioning: positive, latent });
    negative = add('ReferenceLatent', { conditioning: negative, latent });
  }
  const guider = add('CFGGuider', { model, positive, negative, cfg: 1 });
  const noise = add('RandomNoise', { noise_seed: '{{seed}}' });
  const sampler = add('KSamplerSelect', { sampler_name: 'euler' });
  const sigmas = add('Flux2Scheduler', { steps: 4, width: 768, height: 1024 });
  const latent_image = add('EmptyFlux2LatentImage', { width: 768, height: 1024, batch_size: 1 });
  const samples = add('SamplerCustomAdvanced', { noise, guider, sampler, sigmas, latent_image });
  const image = add('VAEDecode', { samples, vae });
  const output = add('SaveImage', { images: image, filename_prefix: '{{prefix}}' });
  return { nodes, outputNode: output[0] };
}
function flux3(edit, referenceCount = 4) {
  const { nodes, add } = graph();
  const model = add('UNETLoader', { unet_name: 'flux3-image-klein-int8-convrot.safetensors', weight_dtype: 'default' });
  const clip = add('CLIPLoader', { clip_name: 'qwen3vl_4b_int8_convrot.safetensors', type: 'flux3', device: 'default' });
  const vae = add('VAELoader', { vae_name: 'flux2-vae.safetensors' });
  let positive = add('CLIPTextEncode', { clip, text: '{{prompt}}' });
  let negative = add('ConditioningZeroOut', { conditioning: positive });
  if (edit) for (let i = 0; i < referenceCount; i++) {
    const image = add('LoadImage', { image: `{{ref${i}}}` });
    const sized = add('ImageScaleToTotalPixels', { image, upscale_method: 'lanczos', megapixels: 0.25, resolution_steps: 1 });
    const latent = add('VAEEncode', { pixels: sized, vae });
    positive = add('ReferenceLatent', { conditioning: positive, latent });
    negative = add('ReferenceLatent', { conditioning: negative, latent });
  }
  const latent_image = add('EmptyFlux2LatentImage', { width: 768, height: 1024, batch_size: 1 });
  const samples = add('KSampler', { model, positive, negative, latent_image, seed: '{{seed}}', steps: 16, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 });
  const image = add('VAEDecode', { samples, vae });
  const output = add('SaveImage', { images: image, filename_prefix: '{{prefix}}' });
  return { nodes, outputNode: output[0] };
}
function qwen() {
  const { nodes, add } = graph();
  const unet = add('UNETLoader', { unet_name: 'qwen_image_edit_2511_fp8mixed.safetensors', weight_dtype: 'default' });
  const sampling = add('ModelSamplingAuraFlow', { model: unet, shift: 3.1 });
  const model = add('CFGNorm', { model: sampling, strength: 1 });
  const clip = add('CLIPLoader', { clip_name: 'qwen_2.5_vl_7b_fp8_scaled.safetensors', type: 'qwen_image', device: 'cpu' });
  const vae = add('VAELoader', { vae_name: 'qwen_image_vae.safetensors' });
  const refs = Array.from({ length: 4 }, (_, i) => add('LoadImage', { image: `{{ref${i}}}` }));
  // Plus は入力3枚。横顔と顔寄りを1枚に連結し、4つの視点を全部渡す。
  const sheet = add('ImageStitch', { image1: refs[2], image2: refs[3], direction: 'right', match_image_size: true, spacing_width: 0, spacing_color: 'white' });
  const image1 = add('ImageScale', { image: refs[0], upscale_method: 'lanczos', width: 768, height: 1024, crop: 'disabled' });
  const positive = add('TextEncodeQwenImageEditPlus', { clip, vae, image1, image2: refs[1], image3: sheet, prompt: '{{prompt}}' });
  const negative = add('TextEncodeQwenImageEditPlus', { clip, vae, image1, image2: refs[1], image3: sheet, prompt: '' });
  const latent_image = add('VAEEncode', { pixels: image1, vae });
  const samples = add('KSampler', { model, positive, negative, latent_image, seed: '{{seed}}', steps: 40, cfg: 4, sampler_name: 'euler', scheduler: 'simple', denoise: 1 });
  const image = add('VAEDecode', { samples, vae });
  const output = add('SaveImage', { images: image, filename_prefix: '{{prefix}}' });
  return { nodes, outputNode: output[0] };
}
function sdxl() {
  const { nodes, add } = graph();
  const load = add('CheckpointLoaderSimple', { ckpt_name: 'animagine-xl-4.0.safetensors' });
  const positive = add('CLIPTextEncode', { clip: [load[0], 1], text: '{{prompt}}' });
  const negative = add('CLIPTextEncode', { clip: [load[0], 1], text: 'low quality, blurry, text, watermark, signature, child, teenager, revealing clothes' });
  const latent_image = add('EmptyLatentImage', { width: 768, height: 1024, batch_size: 1 });
  const samples = add('KSampler', { model: load, positive, negative, latent_image, seed: '{{seed}}', steps: 28, cfg: 5, sampler_name: 'euler_ancestral', scheduler: 'normal', denoise: 1 });
  const image = add('VAEDecode', { samples, vae: [load[0], 2] });
  const output = add('SaveImage', { images: image, filename_prefix: '{{prefix}}' });
  return { nodes, outputNode: output[0] };
}
function zimage() {
  const { nodes, add } = graph();
  const unet = add('UNETLoader', { unet_name: 'z_image_turbo_bf16.safetensors', weight_dtype: 'default' });
  const model = add('ModelSamplingAuraFlow', { model: unet, shift: 3 });
  const clip = add('CLIPLoader', { clip_name: 'qwen_3_4b.safetensors', type: 'lumina2', device: 'cpu' });
  const vae = add('VAELoader', { vae_name: 'ae.safetensors' });
  const positive = add('CLIPTextEncode', { clip, text: '{{prompt}}' });
  const negative = add('ConditioningZeroOut', { conditioning: positive });
  const latent_image = add('EmptySD3LatentImage', { width: 768, height: 1024, batch_size: 1 });
  const samples = add('KSampler', { model, positive, negative, latent_image, seed: '{{seed}}', steps: 9, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 });
  const image = add('VAEDecode', { samples, vae });
  const output = add('SaveImage', { images: image, filename_prefix: '{{prefix}}' });
  return { nodes, outputNode: output[0] };
}
const models = {};
for (const [name, built] of Object.entries({ flux: flux(true), 'flux-base': flux(false), 'flux-reference': flux(true, 1), flux3: flux3(true), 'flux3-base': flux3(false), 'flux3-reference': flux3(true, 1), qwen: qwen(), animagine: sdxl(), zimage: zimage() })) {
  await atomicJson(join(dir, `${name}.api.json`), built.nodes);
  models[name] = { template: `tools/sprites/workflows/${name}.api.json`, outputNode: built.outputNode };
}
await atomicJson(join(dir, 'models.json'), models);
console.log('API 形式のワークフロー9つを書きました。本物の ComfyUI での検証は別です。');
