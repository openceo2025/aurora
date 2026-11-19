/** 視点の数値だけを扱う。毎フレームは新しいベクトルや配列を作らない。 */
export class OfficeCamera {
  x: number;
  y: number;
  zoom = 1;
  width: number;
  height: number;
  private worldWidth: number;
  private worldHeight: number;
  private vx = 0;
  private vy = 0;
  private targetZoom = 1;
  private targetX?: number;
  private targetY?: number;
  constructor(worldWidth: number, worldHeight: number, width: number, height: number) {
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.width = width;
    this.height = height;
    this.x = worldWidth / 2;
    this.y = worldHeight / 2;
    this.clamp();
  }
  private clamp() {
    const halfWidth = this.width / this.zoom / 2,
      halfHeight = this.height / this.zoom / 2;
    const x = this.x,
      y = this.y;
    this.x =
      halfWidth * 2 >= this.worldWidth
        ? this.worldWidth / 2
        : Math.max(halfWidth, Math.min(this.worldWidth - halfWidth, this.x));
    this.y =
      halfHeight * 2 >= this.worldHeight
        ? this.worldHeight / 2
        : Math.max(halfHeight, Math.min(this.worldHeight - halfHeight, this.y));
    if (x !== this.x) this.vx = 0;
    if (y !== this.y) this.vy = 0;
  }
  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.clamp();
  }
  pan(dx: number, dy: number) {
    this.targetX = undefined;
    this.targetY = undefined;
    this.vx = this.vy = 0;
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.clamp();
  }
  release(vx: number, vy: number) {
    this.vx = -vx / this.zoom;
    this.vy = -vy / this.zoom;
    this.targetZoom = Math.max(1, Math.min(4, Math.round(this.zoom)));
  }
  zoomAt(zoom: number, screenX: number, screenY: number) {
    const worldX = this.toWorldX(screenX),
      worldY = this.toWorldY(screenY);
    this.targetX = this.targetY = undefined;
    this.vx = this.vy = 0;
    this.zoom = Math.max(1, Math.min(4, zoom));
    this.targetZoom = this.zoom;
    this.x = worldX - (screenX - this.width / 2) / this.zoom;
    this.y = worldY - (screenY - this.height / 2) / this.zoom;
    this.clamp();
  }
  settleZoom() {
    this.targetZoom = Math.max(1, Math.min(4, Math.round(this.zoom)));
  }
  focus(x: number, y: number) {
    this.targetX = x;
    this.targetY = y;
    this.targetZoom = Math.max(2, Math.round(this.zoom));
    this.vx = this.vy = 0;
  }
  tick(ms: number) {
    const ease = 1 - Math.exp(-ms / 100);
    this.zoom += (this.targetZoom - this.zoom) * ease;
    if (Math.abs(this.zoom - this.targetZoom) < 0.001) this.zoom = this.targetZoom;
    if (this.targetX !== undefined && this.targetY !== undefined) {
      this.x += (this.targetX - this.x) * ease;
      this.y += (this.targetY - this.y) * ease;
    } else {
      this.x += this.vx * ms;
      this.y += this.vy * ms;
      const friction = Math.exp(-ms / 160);
      this.vx *= friction;
      this.vy *= friction;
      if (Math.abs(this.vx) < 0.002) this.vx = 0;
      if (Math.abs(this.vy) < 0.002) this.vy = 0;
    }
    this.clamp();
    if (
      this.zoom === this.targetZoom &&
      this.vx === 0 &&
      this.vy === 0 &&
      (this.targetX === undefined || Math.abs(this.x - this.targetX) < 0.05) &&
      (this.targetY === undefined || Math.abs(this.y - this.targetY) < 0.05)
    ) {
      this.x = Math.round(this.x * this.zoom) / this.zoom;
      this.y = Math.round(this.y * this.zoom) / this.zoom;
    }
  }
  toWorldX(screenX: number) {
    return (screenX - this.width / 2) / this.zoom + this.x;
  }
  toWorldY(screenY: number) {
    return (screenY - this.height / 2) / this.zoom + this.y;
  }
  toScreenX(worldX: number) {
    return (worldX - this.x) * this.zoom + this.width / 2;
  }
  toScreenY(worldY: number) {
    return (worldY - this.y) * this.zoom + this.height / 2;
  }
}
