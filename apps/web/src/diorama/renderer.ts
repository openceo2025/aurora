import { Application, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import "pixi.js/prepare";
import type { ArtifactRef } from "@aurora/contracts";
import { loadOfficeArt, type OfficeArt } from "./atlas.ts";
import { OfficeCamera } from "./camera.ts";
import type { ActorState, OfficeEngine } from "./engine.ts";
import type { Facing } from "./map.ts";

export type OfficeTime = "morning" | "day" | "evening" | "night";
const light = {
  morning: { tint: 0xffefdc, beam: 0.23, glow: 0.13 },
  day: { tint: 0xffffff, beam: 0.13, glow: 0.1 },
  evening: { tint: 0xdfad95, beam: 0.17, glow: 0.26 },
  night: { tint: 0x718da4, beam: 0.02, glow: 0.5 },
};
type Pose = "walk" | "idle" | "sit" | "stand" | "cheer" | "worry" | "clap";
interface View {
  actor: Readonly<ActorState>;
  body: Sprite;
  shadow: Sprite;
  music: Sprite;
  note: Container;
  text: Text;
  nameplate?: Text;
  frames: Record<Pose, Record<Facing, Texture[]>>;
  frame: number;
  lastSound: number;
  noteText: string;
}
export interface OfficeStats {
  fps: number;
  frames: number;
  worstFrameMs: number;
  active: number;
  moving: number;
  zoom: number;
  renderer: string;
}
interface RendererOptions {
  reduced: boolean;
  time: OfficeTime;
  onReady: () => void;
  onError: (message: string) => void;
  onStats: (stats: OfficeStats) => void;
  onNote: (id: string, text: string) => void;
  showNames?: boolean;
}

function animationFrames(art: OfficeArt, key: string): View["frames"] {
  const poses: Pose[] = ["walk", "idle", "sit", "stand", "cheer", "worry", "clap"];
  const directions: Facing[] = ["n", "e", "s", "w"];
  const result = {} as View["frames"];
  for (const pose of poses) {
    const byDirection = {} as Record<Facing, Texture[]>;
    for (const direction of directions) {
      const name = `${key}_${pose}_${pose === "walk" ? direction : direction === "n" ? "n" : "s"}`;
      const frames = art.people.animations[name];
      if (!frames || frames.length < (pose === "walk" ? 8 : 4)) throw new Error(`人物の絵が足りません：${name}`);
      byDirection[direction] = frames;
    }
    result[pose] = byDirection;
  }
  return result;
}
/** 数値・既存Spriteだけを更新。道探しと文章の更新は出来事/目的地の変更時だけ。 */
export class OfficeRenderer {
  private app = new Application();
  private engine: OfficeEngine;
  private options: RendererOptions;
  private world = new Container();
  // 床の360枚は独立した描画群。人の重なり順が変わっても床の命令を作り直さない。
  private floor = new Container({ isRenderGroup: true });
  private objects = new Container();
  private notes = new Container();
  private views: View[] = [];
  private beams: Graphics[] = [];
  private glows: Graphics[] = [];
  private camera?: OfficeCamera;
  private observer?: ResizeObserver;
  private cancelled = false;
  private ready = false;
  private host: HTMLElement;
  private time: OfficeTime;
  private reduced: boolean;
  private lighting = 0;
  private tintR = 255;
  private tintG = 255;
  private tintB = 255;
  private lastStat = 0;
  private frameCount = 0;
  private worstFrame = 0;
  private lastFrame = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private downX = 0;
  private downY = 0;
  private downAt = 0;
  private moved = false;
  private lastX = 0;
  private lastY = 0;
  private lastMove = 0;
  private vx = 0;
  private vy = 0;
  private pinchDistance = 0;
  private pinchZoom = 1;
  private tappedId = "";
  private tappedAt = 0;
  private preview = new Container();
  private previewText?: Text;
  private previewImage?: Sprite;
  private previewUrl = "";
  private previewSerial = 0;
  constructor(host: HTMLElement, engine: OfficeEngine, options: RendererOptions) {
    this.host = host;
    this.engine = engine;
    this.options = options;
    this.time = options.time;
    this.reduced = options.reduced;
    void this.init();
  }
  private async init() {
    try {
      const art = await loadOfficeArt();
      if (this.cancelled) return;
      const css = getComputedStyle(this.host);
      await this.app.init({
        width: this.host.clientWidth || 360,
        height: this.host.clientHeight || 480,
        resolution: Math.min(2, devicePixelRatio || 1),
        autoDensity: true,
        antialias: false,
        roundPixels: true,
        preference: ["webgl", "canvas"],
        backgroundColor: 0x11272d,
        sharedTicker: false,
        autoStart: false,
      });
      if (this.cancelled) {
        this.app.destroy(true, { children: true });
        return;
      }
      this.ready = true;
      this.host.appendChild(this.app.canvas);
      this.app.canvas.setAttribute("aria-hidden", "true");
      this.world.addChild(this.floor, this.objects);
      this.objects.sortableChildren = true;
      this.objects.addChild(this.preview);
      this.preview.zIndex = 10000;
      this.preview.addChild(new Graphics().rect(0, 0, 72, 54).fill(0x18313a).rect(3, 3, 66, 48).fill(0xf7f1e8));
      this.previewText = new Text({
        text: "",
        style: {
          fontFamily: css.getPropertyValue("--ui-font"),
          fontSize: parseFloat(css.getPropertyValue("--ui-text")),
          fill: 0x302b36,
          wordWrap: true,
          wordWrapWidth: 60,
        },
      });
      this.previewText.position.set(6, 6);
      this.preview.addChild(this.previewText);
      this.preview.visible = false;
      this.app.stage.addChild(this.world, this.notes);
      const office = this.engine.office;
      this.camera = new OfficeCamera(
        office.width * 32,
        office.height * 32,
        this.host.clientWidth,
        this.host.clientHeight,
      );
      const texture = (key: string) => {
        const frame = art.tiles.textures[key];
        if (!frame) throw new Error(`家具の絵がありません：${key}`);
        return frame;
      };
      for (let y = 0; y < office.height; y++)
        for (let x = 0; x < office.width; x++) {
          const wall = office.floor[y]?.[x] === "#";
          const tile = new Sprite(texture(wall ? "wall" : (x + y) % 2 ? "floor_a" : "floor_b"));
          tile.position.set(x * 32, y * 32 + (wall ? -16 : 0));
          this.floor.addChild(tile);
        }
      for (const item of office.furniture) {
        const furniture = new Sprite(texture(item.frame));
        furniture.position.set(item.x * 32, (item.y + item.h) * 32 - furniture.height);
        furniture.zIndex = item.behind ? -10 : (item.y + item.h) * 32 - 2;
        this.objects.addChild(furniture);
        if (item.foreground) {
          const front = new Sprite(texture(item.foreground));
          front.position.copyFrom(furniture.position);
          front.zIndex = (item.y + item.h) * 32 + 20;
          this.objects.addChild(front);
        }
        if (item.frame === "window") {
          const beam = new Graphics().poly([0, 0, 64, 0, 116, 160, 28, 160]).fill(0xffe6b0);
          beam.position.set(item.x * 32, 32);
          this.floor.addChild(beam);
          this.beams.push(beam);
        }
        if (item.frame === "desk" || item.frame === "editing") {
          const glow = new Graphics().ellipse(0, 0, 23, 14).fill(0x9ce4de);
          glow.position.set(item.x * 32 + 34, item.y * 32 + 24);
          glow.zIndex = furniture.zIndex + 1;
          this.objects.addChild(glow);
          this.glows.push(glow);
        }
      }
      const musicTexture = new Graphics().rect(2, 0, 2, 8).rect(3, 0, 5, 2).circle(1, 8, 2).fill(0xebbd8c);
      const noteTexture = this.app.renderer.generateTexture(musicTexture);
      musicTexture.destroy();
      for (let i = 0; i <= this.engine.actors.length; i++) {
        const actor = i === this.engine.actors.length ? this.engine.avatar : this.engine.actors[i]!;
        const frames = animationFrames(art, actor.art),
          body = new Sprite(frames.idle.s[0]);
        body.anchor.set(0.5, 1);
        body.roundPixels = true;
        const shadow = new Sprite(texture("shadow"));
        shadow.anchor.set(0.5);
        shadow.alpha = 0.45;
        const music = new Sprite(noteTexture);
        music.visible = false;
        this.objects.addChild(shadow, body, music);
        const text = new Text({
          text: "",
          style: {
            fontFamily: css.getPropertyValue("--ui-font"),
            fontSize: parseFloat(css.getPropertyValue("--ui-text")) || 16,
            fill: css.getPropertyValue("--ui-ink").trim(),
          },
        });
        const background = new Graphics()
          .roundRect(0, 0, 244, 30, parseFloat(css.getPropertyValue("--ui-radius-s")))
          .fill(css.getPropertyValue("--ui-panel").trim())
          .stroke({ color: css.getPropertyValue("--ui-line").trim(), width: 1 });
        text.position.set(8, 3);
        const note = new Container();
        note.addChild(background, text);
        note.visible = false;
        this.notes.addChild(note);
        const nameplate = this.options.showNames
          ? new Text({
              text:
                actor.role === "staff"
                  ? `制作 ${actor.name}`
                  : actor.role === "secretary"
                    ? `秘書 ${actor.name}`
                    : actor.name,
              style: {
                fontFamily: css.getPropertyValue("--ui-font"),
                fontSize: parseFloat(css.getPropertyValue("--ui-text")) || 16,
                fill: css.getPropertyValue("--ui-ink").trim(),
                stroke: { color: css.getPropertyValue("--ui-bg").trim(), width: 4 },
              },
            })
          : undefined;
        if (nameplate) {
          nameplate.anchor.set(0.5, 1);
          this.notes.addChild(nameplate);
        }
        this.views.push({
          actor,
          body,
          shadow,
          music,
          note,
          text,
          nameplate,
          frames,
          frame: -1,
          lastSound: 0,
          noteText: "",
        });
      }
      // 二枚のアトラスを最初にGPUへ送る。最初の歩行で全絵を転送しない。
      await this.app.renderer.prepare.upload(this.world);
      if (this.cancelled) return;
      this.observer = new ResizeObserver(() => {
        if (!this.ready) return;
        const w = this.host.clientWidth,
          h = this.host.clientHeight;
        if (w && h) {
          this.app.renderer.resize(w, h);
          this.camera?.resize(w, h);
        }
      });
      this.observer.observe(this.host);
      this.host.addEventListener("pointerdown", this.pointerDown);
      this.host.addEventListener("pointermove", this.pointerMove);
      this.host.addEventListener("pointerup", this.pointerUp);
      this.host.addEventListener("pointercancel", this.pointerCancel);
      this.host.addEventListener("wheel", this.wheel, { passive: false });
      this.lastStat = performance.now();
      this.app.ticker.maxFPS = 0;
      this.app.ticker.add(this.tick);
      this.app.start();
      this.options.onReady();
    } catch (error) {
      if (!this.cancelled) {
        console.error("Office renderer initialization failed", error);
        this.options.onError("事務所の絵を読み込めませんでした。もう一度開いてください。");
      }
    }
  }
  setTime(time: OfficeTime) {
    this.time = time;
  }
  setReduced(reduced: boolean) {
    this.reduced = reduced;
  }
  async setPreview(artifact: ArtifactRef | undefined, agentId?: string) {
    if (!this.ready) return;
    if (!artifact) {
      this.preview.visible = false;
      this.previewUrl = "";
      this.previewSerial++;
      this.previewImage?.destroy({ texture: true, textureSource: true });
      this.previewImage = undefined;
      return;
    }
    if (artifact.url === this.previewUrl) return;
    const actor = agentId ? this.engine.getActor(agentId) : undefined;
    const station = actor?.stationId
      ? this.engine.office.stations.find((station) => station.id === actor.stationId)
      : undefined;
    this.preview.position.set(station ? station.x * 32 - 20 : 448, station ? station.y * 32 - 80 : 352);
    this.preview.visible = true;
    this.previewUrl = artifact.url;
    const serial = ++this.previewSerial;
    this.previewImage?.destroy({ texture: true, textureSource: true });
    this.previewImage = undefined;
    if (this.previewText) this.previewText.text = "";
    try {
      if (artifact.kind === "image") {
        const element = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error("preview_unavailable"));
          image.src = artifact.url;
        });
        if (this.cancelled || serial !== this.previewSerial) return;
        const texture = Texture.from(element);
        const image = new Sprite(texture);
        const scale = Math.min(66 / texture.width, 48 / texture.height);
        image.scale.set(scale);
        image.position.set(3, 3);
        this.preview.addChild(image);
        this.previewImage = image;
      } else if (["text", "json", "code"].includes(artifact.kind)) {
        const response = await fetch(artifact.url);
        if (!response.ok) throw new Error();
        const text = await response.text();
        if (!this.cancelled && serial === this.previewSerial && this.previewText)
          this.previewText.text = text.slice(0, 28);
      } else this.preview.visible = false;
    } catch {
      if (serial === this.previewSerial) this.preview.visible = false;
    }
  }
  focus(id: string) {
    const actor = id === "user" ? this.engine.avatar : this.engine.getActor(id);
    if (actor) this.camera?.focus(actor.x, actor.y);
  }
  private tick = () => {
    const now = performance.now(),
      rawElapsed = this.lastFrame ? now - this.lastFrame : 16.67,
      elapsed = Math.min(50, rawElapsed);
    this.lastFrame = now;
    this.engine.tick(now);
    const camera = this.camera!;
    camera.tick(elapsed);
    this.world.scale.set(camera.zoom);
    this.world.position.set(camera.width / 2 - camera.x * camera.zoom, camera.height / 2 - camera.y * camera.zoom);
    const target = light[this.time],
      mix = 1 - Math.exp(-elapsed / 120);
    this.tintR += (((target.tint >> 16) & 255) - this.tintR) * mix;
    this.tintG += (((target.tint >> 8) & 255) - this.tintG) * mix;
    this.tintB += ((target.tint & 255) - this.tintB) * mix;
    const tint = (Math.round(this.tintR) << 16) | (Math.round(this.tintG) << 8) | Math.round(this.tintB);
    this.floor.tint = tint;
    this.objects.tint = tint;
    this.lighting += (target.beam - this.lighting) * mix;
    for (let i = 0; i < this.beams.length; i++) this.beams[i]!.alpha = this.lighting;
    for (let i = 0; i < this.glows.length; i++) {
      const glow = this.glows[i]!;
      glow.alpha += (target.glow - glow.alpha) * mix;
    }
    let moving = 0;
    for (let i = 0; i < this.views.length; i++) {
      const view = this.views[i]!,
        actor = view.actor;
      view.body.visible = view.shadow.visible = actor.active;
      if (!actor.active) {
        if (view.nameplate) view.nameplate.visible = false;
        view.note.visible = false;
        view.music.visible = false;
        continue;
      }
      const walking = actor.mode === "walking";
      if (walking) moving++;
      const pose: Pose = walking
        ? "walk"
        : actor.effect !== "none"
          ? actor.effect
          : actor.mode === "working"
            ? actor.activity === "writing" ||
              actor.activity === "coding" ||
              actor.activity === "thinking" ||
              actor.activity === "reviewing" ||
              actor.activity === "editing"
              ? "sit"
              : "stand"
            : "idle";
      const frames = view.frames[pose][actor.facing];
      const frame = this.reduced
        ? 0
        : Math.floor(now / (walking ? 90 : pose === "idle" ? 350 : 160) + i) % frames.length;
      const texture = frames[frame]!;
      if (view.body.texture !== texture) view.body.texture = texture;
      view.body.position.set(Math.round(actor.x), Math.round(actor.y));
      view.body.zIndex = actor.y;
      view.body.tint = actor.id === this.engine.getSnapshot().selected ? 0xffe3ac : 0xffffff;
      view.shadow.position.set(actor.x, actor.y - 2);
      view.shadow.zIndex = actor.y - 50;
      view.music.visible = actor.activity === "composing" && actor.mode === "working";
      if (view.music.visible) {
        view.music.position.set(actor.x + 17, actor.y - 44 - (this.reduced ? 0 : (now / 120) % 16));
        view.music.zIndex = actor.y + 1;
      }
      if (frame !== view.frame && now - view.lastSound > 180) {
        if (walking && (frame === 0 || frame === 4)) {
          this.engine.sound("step");
          view.lastSound = now;
        } else if (pose === "sit" && frame % 2 === 0) {
          this.engine.sound("typing");
          view.lastSound = now;
        }
      }
      view.frame = frame;
      if (actor.note !== view.noteText) {
        view.noteText = actor.note;
        view.text.text = actor.note.length > 14 ? `${actor.note.slice(0, 14)}…` : actor.note;
      }
      const sx = camera.toScreenX(actor.x),
        sy = camera.toScreenY(actor.y - 48) - 36;
      if (view.nameplate) {
        const y = camera.toScreenY(actor.y) + view.nameplate.height + 3;
        view.nameplate.visible = y > view.nameplate.height && y < camera.height && sx >= 0 && sx <= camera.width;
        view.nameplate.position.set(sx, y);
      }
      view.note.visible = Boolean(actor.note) && sx >= 0 && sx <= camera.width && sy > 0 && sy < camera.height;
      if (view.note.visible) {
        view.note.position.set(Math.max(4, Math.min(camera.width - 248, sx - 122)), sy);
        // 同じ高さにいる人物の一行を重ねない。既存の座標だけで上へずらす。
        for (let pass = 0; pass < i; pass++) {
          let collision = false;
          for (let j = 0; j < i; j++) {
            const other = this.views[j]!.note;
            if (
              other.visible &&
              view.note.x < other.x + 244 &&
              view.note.x + 244 > other.x &&
              view.note.y < other.y + 32 &&
              view.note.y + 32 > other.y
            ) {
              view.note.y = other.y - 34;
              collision = true;
            }
          }
          if (!collision) break;
        }
        if (view.note.y < 4) view.note.visible = false;
      }
    }
    this.frameCount++;
    this.worstFrame = Math.max(this.worstFrame, rawElapsed);
    if (now - this.lastStat >= 1000) {
      const seconds = this.lastStat ? (now - this.lastStat) / 1000 : 1;
      this.options.onStats({
        fps: this.frameCount / seconds,
        frames: this.frameCount,
        worstFrameMs: this.worstFrame,
        active: this.engine.getSnapshot().activeCount,
        moving,
        zoom: camera.zoom,
        renderer: this.app.renderer.name,
      });
      this.lastStat = now;
      this.frameCount = 0;
      this.worstFrame = 0;
    }
  };
  private coords(e: PointerEvent) {
    const bounds = this.host.getBoundingClientRect();
    return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
  }
  private pointerDown = (e: PointerEvent) => {
    const p = this.coords(e);
    this.pointers.set(e.pointerId, p);
    this.host.setPointerCapture(e.pointerId);
    this.downX = this.lastX = p.x;
    this.downY = this.lastY = p.y;
    this.downAt = this.lastMove = performance.now();
    this.vx = this.vy = 0;
    if (this.pointers.size > 1) {
      this.moved = true;
      const points = this.pointers.values(),
        a = points.next().value!,
        b = points.next().value!;
      this.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchZoom = this.camera!.zoom;
    } else this.moved = false;
  };
  private pointerMove = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.coords(e),
      now = performance.now();
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size > 1) {
      const points = this.pointers.values(),
        a = points.next().value!,
        b = points.next().value!;
      if (this.pinchDistance)
        this.camera?.zoomAt(
          (this.pinchZoom * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinchDistance,
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
        );
    } else {
      const dx = p.x - this.lastX,
        dy = p.y - this.lastY;
      if (Math.hypot(p.x - this.downX, p.y - this.downY) > 6) this.moved = true;
      if (this.moved) this.camera?.pan(dx, dy);
      const dt = Math.max(8, now - this.lastMove);
      this.vx = dx / dt;
      this.vy = dy / dt;
    }
    this.lastX = p.x;
    this.lastY = p.y;
    this.lastMove = now;
  };
  private pointerUp = (e: PointerEvent) => {
    const p = this.coords(e),
      now = performance.now();
    this.pointers.delete(e.pointerId);
    if (this.pointers.size) {
      const next = this.pointers.values().next().value!;
      this.lastX = next.x;
      this.lastY = next.y;
      this.pinchDistance = 0;
      return;
    }
    if (this.moved)
      this.camera?.release(
        now - this.lastMove < 80 && !this.reduced ? this.vx : 0,
        now - this.lastMove < 80 && !this.reduced ? this.vy : 0,
      );
    else if (now - this.downAt < 800) this.tap(p.x, p.y, now);
    this.camera?.settleZoom();
  };
  private pointerCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.moved = true;
    this.camera?.release(0, 0);
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const bounds = this.host.getBoundingClientRect();
    this.camera?.zoomAt(this.camera.zoom + (e.deltaY > 0 ? -1 : 1), e.clientX - bounds.left, e.clientY - bounds.top);
    this.camera?.settleZoom();
  };
  private tap(x: number, y: number, now: number) {
    for (let i = this.views.length - 2; i >= 0; i--) {
      const view = this.views[i]!;
      if (
        view.note.visible &&
        x >= view.note.x &&
        x <= view.note.x + 244 &&
        y >= view.note.y &&
        y <= view.note.y + 30
      ) {
        this.options.onNote(view.actor.id, view.noteText);
        return;
      }
    }
    const camera = this.camera!,
      wx = camera.toWorldX(x),
      wy = camera.toWorldY(y);
    for (let i = this.views.length - 2; i >= 0; i--) {
      const actor = this.views[i]!.actor;
      if (actor.active && Math.abs(wx - actor.x) < 17 && wy >= actor.y - 46 && wy <= actor.y + 3) {
        if (this.tappedId === actor.id && now - this.tappedAt < 280) {
          this.engine.cancelTalk();
          this.focus(actor.id);
          this.tappedId = "";
        } else {
          this.tappedId = actor.id;
          this.tappedAt = now;
          this.engine.talkTo(actor.id, now);
        }
        return;
      }
    }
    this.engine.moveAvatar(Math.floor(wx / 32), Math.floor(wy / 32));
  }
  destroy() {
    this.cancelled = true;
    this.previewImage?.destroy({ texture: true, textureSource: true });
    this.previewImage = undefined;
    this.observer?.disconnect();
    this.host.removeEventListener("pointerdown", this.pointerDown);
    this.host.removeEventListener("pointermove", this.pointerMove);
    this.host.removeEventListener("pointerup", this.pointerUp);
    this.host.removeEventListener("pointercancel", this.pointerCancel);
    this.host.removeEventListener("wheel", this.wheel);
    if (this.ready) {
      this.ready = false;
      this.app.stop();
      this.app.destroy(true, { children: true, texture: false, textureSource: false });
    }
  }
}
