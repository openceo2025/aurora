// 小規模比較用の入力。データ本体（T-023/T-024）には書き戻さない。
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicJson, readJson, validateQueue, digest } from './pipeline.mjs';
const [stage, destination, selectionPath] = process.argv.slice(2);
const comparisonModels = ['flux', 'flux3'];
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const people = [
  { id: 'pilot-nao', basePose: 'His right hand lightly touches the white headphone earcup at the right side of his neck, with all five fingers visible; his left arm rests at his side and a thin dark fabric band circles his left wrist', style: 'clean anime illustration, uniform crisp linework, adult proportions',
    identity: 'An original 22-year-old adult man, slender build, slightly tall, short very dark navy hair with a small unruly fringe, teal eyes, slightly downturned outer eye corners',
    outfits: { normal: 'plain white T-shirt, loose teal shirt jacket, slim black trousers, white headphones around the neck, thin fabric band on the left wrist', formal: 'closed charcoal suit jacket, plain white shirt, dark tailored trousers', sport: 'opaque navy long-sleeved athletic top and loose full-length training trousers', off: 'opaque cream crew-neck knit sweater and dark full-length trousers' } },
  { id: 'pilot-sumika', basePose: 'An A4-sized thin rectangular digital tablet, with a completely plain matte dark graphite back and no symbol, is tucked under her left forearm; her right hand lightly supports its upper edge; it is a large tablet, clearly wider than her hand', style: 'photorealistic isolated cutout catalog photograph, natural skin texture, realistic adult facial proportions, soft neutral light falling only on the subject, original fictional person',
    identity: 'An original 27-year-old adult woman, slender build, upright posture, long black hair tied in a low ponytail, deep navy eyes, thin silver-rimmed glasses, calm eyes',
    outfits: { normal: 'navy blazer, opaque white blouse, matching slim navy trousers, small silver lapel pin', formal: 'closed dark grey tailored jacket, opaque ivory high-neck blouse, long dark trousers', sport: 'opaque charcoal long-sleeved athletic top and full-length training trousers', off: 'opaque loose navy knit sweater and full-length cream trousers' } }
];
const framing = 'One adult person only, standing, knees-up portrait, body turned slightly, face toward viewer, centered with head margin, identical camera distance and subject size, hands fully visible, opaque modest clothes. The entire background is a perfectly uniform flat graphic magenta #ff00ff color field, identical color at the corners, edges and behind the subject; no gradient, no vignette, no halo, no texture and no cast shadow. No scenery, no text, no logo, no signature.';
const variants = [
  ['smile_1','base','normal','A tiny relaxed smile, soft eyes, shoulders neutral.'],
  ['smile_2','base','normal','A clear warm smile, eyes gently narrowed, hands relaxed below the chest.'],
  ['joy_3','base','normal','A broad happy smile, raised eyebrows, shoulders lifted slightly, one hand open near the shoulder.'],
  ['thinking_2','base','normal','Brows slightly knit, lips closed, eyes looking just downward, one hand resting below the chin without covering the face.'],
  ['surprised_2','base','normal','Wide eyes, raised brows, small open mouth, shoulders pulled back slightly.'],
  ['troubled_2','base','normal','Inner brows raised, hesitant closed mouth, head tilted a little, hands loosely together at the waist.'],
  ['serious_2','base','normal','Focused forward gaze, lowered straight brows, firm closed lips, squared shoulders.'],
  ['down_2','base','normal','Gaze lowered, inner brows gently raised, small downturned mouth, shoulders slightly lowered.'],
  ['proud_2','base','normal','Confident small smile, chin lifted slightly, one hand on hip, relaxed shoulders.'],
  ['shy_2','base','normal','Eyes turned a little to the side, faint blush, small bashful smile, hand at the back of the neck without covering the face.'],
  ['work_idea','work','normal','Eyebrows raised with realization, bright eyes, one index finger lifted beside the shoulder.'],
  ['work_point','work','normal','Focused friendly face, one open hand indicating the empty space beside the body, torso stays in place.'],
  ['work_nod','work','normal','Gentle nod, calm approving smile, hands relaxed at the waist.'],
  ['work_stretch','work','normal','Eyes softly closed, mouth in a small relieved smile, shoulders stretching back, hands below the head.'],
  ['outfit_formal','outfit','formal','Calm neutral face, hands loosely resting at the waist.'],
  ['outfit_sport','outfit','sport','Friendly smile, hands relaxed below the chest.'],
  ['outfit_off','outfit','off','Quiet relaxed smile, shoulders loose, gaze toward viewer.'],
  ['close_relaxed','close','normal','Unguarded soft smile, relaxed eyelids, shoulders loose, head slightly tilted.'],
  ['close_honest','close','normal','Sincere vulnerable expression, gentle forward gaze, slightly parted lips, one hand near the chest.'],
  ['close_shy','close','off','Subtle bashful smile, faint cheek blush, eyes looking a little aside, hands gently together at the waist.']
];
try {
  if (!destination || !['bases','references','variants'].includes(stage)) throw new Error('使い方: node tools/sprites/pilot.mjs <bases|references|variants> <待ち行列JSON> [選択JSON]');
  const selection = stage === 'bases' ? {} : await readJson(resolve(selectionPath));
  const jobs = [];
  const referenceFraming = 'One original adult person only, preserve the reference identity and specified viewing angle, opaque modest clothes. Flat solid magenta #ff00ff background, no scenery, no text, no logo, no signature.';
  const add = (p, model, sprite, phase, prompt, ref, refs = []) => jobs.push({ look: p.id, sprite, key: `${p.id}/${sprite}`, phase, model, seed: Number.parseInt(digest(`${p.id}/${sprite.replace(/^(flux3?|qwen)_/, '').replace(/(flux3?|qwen)_base_/, 'base_')}`).slice(0,8),16), background: '#ff00ff', prompt: `${prompt}. Centered in the frame is ${p.identity}. Even diffuse lighting leaves the facial features clearly visible. ${phase === 'reference' ? referenceFraming : framing}`, reference: ref, references: refs });
  for (const person of people) {
    if (stage === 'bases') {
      const models = ['flux-base','flux3-base'];
      for (const model of models) for (let i=1;i<=3;i++) add(person,model,`base_${model.replace('-','_')}_${i}`,'base',`${person.style}. ${person.outfits.normal}. Neutral expression${person.basePose ? '. '+person.basePose : ''}`);
      if (person.id === 'pilot-sumika') for (const model of ['flux-base','flux3-base']) for (let i=1;i<=3;i++) add(person,model,`painted_${model.replace('-','_')}_${i}`,'base',`A hand-painted digital illustration with clearly visible painterly brush strokes on the face, hair and fabric, softly modeled three-dimensional forms, semi-realistic stylized adult facial proportions and illustrated materials; the subject is visibly painted rather than photographic; no cel shading or hard black outlines. ${person.outfits.normal}. Neutral expression${person.basePose ? '. '+person.basePose : ''}`);
    } else {
      const chosen = selection[person.id];
      if (!chosen?.base || chosen.approvedBase !== true) throw new Error(`${person.id}: オーナーが選んだ基準絵と approvedBase:true が必要です。`);
      const base = resolve(root, chosen.base);
      const referencePrefix = chosen.referencePrefix ?? '';
      if (referencePrefix && !/^[a-z0-9][a-z0-9_-]{0,20}_$/i.test(referencePrefix)) throw new Error('参照の版のprefixが不正です。');
      for (const model of comparisonModels) {
        if (stage === 'references') {
          const views = {
            front: 'Strict straight-on front view, head and shoulders square to the camera, both eyes visible, knees-up framing',
            angle: 'Clear three-quarter view: turn the head AND torso 45 degrees to the right, both eyes remain visible, knees-up framing',
            side: 'Strict 90-degree side profile: head AND torso face to the right, only one eye visible, the nose and lips form a side silhouette, knees-up framing; do not face the viewer',
            face: 'Tight front-facing head-and-shoulders close-up: the face and hair fill most of the image; frame from just above the hair to the upper chest, with no waist or legs visible'
          };
          for (const [outfit, clothes] of Object.entries(person.outfits)) for (const [view, instruction] of Object.entries(views)) {
            add(person,`${model}-reference`,`${referencePrefix}${model}_${outfit}_ref_${view}`,'reference',`${person.style}. Same identity as the reference image. Wear only: ${clothes}`,base,[base,base,base,base]);
            jobs.at(-1).referenceOutfit = outfit;
            jobs.at(-1).referenceView = view;
            jobs.at(-1).seed = Number.parseInt(digest(`${person.id}/${outfit}_ref_${view}`).slice(0,8),16);
            const hands = person.id === 'pilot-sumika' ? 'Keep the plain tablet tucked under the left arm, with both fully formed hands below the chest.' : 'Both hands are empty, relaxed below the chest, fully formed and visible; no handheld objects.';
            jobs.at(-1).prompt += ` Required camera and pose change: ${instruction}. ${view === 'face' ? 'Keep the entire head and hair visible with a small margin; hands remain outside this close-up.' : hands} Preserve the same face, hair, adult age and illustration or photographic style while changing the camera framing.`;
          }
        } else {
          if (chosen.approvedReferences?.[model] !== true) throw new Error(`${person.id}/${model}: 参照の束を見て approvedReferences を設定してください。`);
          for (const [id,group,outfit,instruction] of variants) {
            const selected = chosen.referenceBundles?.[model]?.[outfit];
            if (selected && (!Array.isArray(selected) || selected.length !== 4 || selected.some(path => typeof path !== 'string' || !path))) throw new Error('選択した参照の束には4枚のパスが必要です。');
            const refs = selected ? selected.map(path => resolve(root, path)) : ['front','angle','side','face'].map(view => join(root, 'art-src/looks', person.id, `${referencePrefix}${model}_${outfit}_ref_${view}.png`));
            add(person,model,`${model}_${id}`,'variant',`${person.style}. ${person.outfits[outfit]}. Preserve the exact same identity and clothing as the references. ${instruction}`,refs[0],refs);
            jobs.at(-1).group = group;
          }
        }
      }
    }
  }
  await atomicJson(resolve(destination), validateQueue({ version:1, jobs }));
  console.log(`${stage}: ${jobs.length}枚の待ち行列を書きました。まだ作画していません。`);
} catch (e) { console.error(e.message); process.exitCode=1; }
