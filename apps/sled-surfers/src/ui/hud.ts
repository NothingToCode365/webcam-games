import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Textures } from "../render/assets.ts";
import type { SteerZone } from "../game/steering.ts";
import { BestChip, Counter, PauseButton, SpeedChip } from "./molecules.ts";
import { TiltGauge } from "./gauge.ts";
import { STATE_COLOR, labelText, plate } from "./atoms.ts";

const ARM_BONES: ReadonlyArray<readonly [number, number]> = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12]];

/** HUD organism: top bar, right column, control cluster. */
export class Hud extends Container {
  readonly coins: Counter;
  readonly gems: Counter;
  readonly distance: Counter;
  readonly best: BestChip;
  readonly speed: SpeedChip;
  readonly pause: PauseButton;
  readonly gauge: TiltGauge;
  private readonly camFrame: Sprite;
  private readonly camCanvas = document.createElement("canvas");
  private readonly camTexture: Texture;
  private readonly camSprite: Sprite;
  private readonly camOverlay = new Graphics();
  private readonly inset = new Container();
  private readonly hearts: Sprite[] = [];
  private readonly tex: Textures;

  constructor(t: Textures) {
    super();
    this.tex = t;
    // Hearts plate 280x92 at 96,278; hearts 0.74x at centres 56/140/224.
    const hp = plate(t, 280, 92);
    hp.position.set(96, 278);
    this.addChild(hp);
    for (let i = 0; i < 3; i++) {
      const h = new Sprite(t.hud_heart_full);
      h.anchor.set(0.5);
      h.scale.set(0.74);
      h.position.set(96 + 56 + i * 84, 278 + 46);
      this.hearts.push(h);
      this.addChild(h);
    }
    this.coins = new Counter(t, new Sprite(t.hud_icon_coin), 300, 104, 64);
    this.coins.position.set(96, 54);
    this.gems = new Counter(t, new Sprite(t.hud_icon_gem), 240, 88, 56);
    this.gems.position.set(96, 174);
    this.distance = new Counter(t, new Sprite(t.hud_icon_distance), 400, 112, 64, " m");
    this.distance.position.set(760, 54);
    this.pause = new PauseButton(t);
    this.pause.position.set(1764, 114);
    this.best = new BestChip(t);
    this.best.position.set(1524, 194);
    this.speed = new SpeedChip(t);
    this.speed.position.set(1524, 906);
    this.gauge = new TiltGauge(t);

    this.inset.position.set(96, 790);
    this.camCanvas.width = 384;
    this.camCanvas.height = 216;
    this.camTexture = Texture.from(this.camCanvas);
    this.camSprite = new Sprite(this.camTexture);
    this.camSprite.position.set(24, 24);
    const mask = new Graphics().roundRect(24, 24, 384, 216, 20).fill(0xffffff);
    this.camSprite.mask = mask;
    this.camOverlay.position.set(24, 24);
    this.camFrame = new Sprite(t.hud_cam_frame);
    const tab = new Graphics().roundRect(36, -18, 250, 40, 18).fill(0xffffff);
    const tabText = labelText("CAMERA (mirrored)", 22, 0x17325c);
    tabText.anchor.set(0.5);
    tabText.position.set(161, 2);
    this.inset.addChild(this.camSprite, mask, this.camOverlay, this.camFrame, tab, tabText);

    this.addChild(this.coins, this.gems, this.distance, this.pause, this.best, this.speed, this.gauge, this.inset);
  }

  /** Draws the mirrored webcam frame plus arm skeleton into the inset. */
  /** Lives display: full hearts, the last lost one cracked briefly, last heart pulsing. */
  setLives(lives: number, _sinceLossMs: number, timeMs: number): void {
    this.hearts.forEach((h, i) => {
      const full = i < lives;
      // The most recently lost heart stays cracked (mock_gameplay_lives); it plays the crack first.
      const cracking = i === lives && lives < 3;
      h.texture = cracking ? this.tex.hud_heart_crack : full ? this.tex.hud_heart_full : this.tex.hud_heart_empty;
      const pulse = lives === 1 && i === 0 ? 1 + 0.08 * Math.sin((timeMs / 1200) * Math.PI * 2) : 1;
      h.scale.set(0.74 * pulse);
    });
  }

  drawCamera(
    video: HTMLVideoElement | null,
    landmarks: readonly { x: number; y: number; visibility: number }[] | null,
    zone: SteerZone,
    placeholder: string | null,
  ): void {
    const ctx = this.camCanvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#1d2740";
    ctx.fillRect(0, 0, 384, 216);
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      const vw = video.videoWidth, vh = video.videoHeight;
      const scale = Math.max(384 / vw, 216 / vh);
      const dw = vw * scale, dh = vh * scale;
      ctx.save();
      ctx.translate(384, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, (384 - dw) / 2, (216 - dh) / 2, dw, dh);
      ctx.restore();
      // landmarks are already mirrored
      var mapX = (x: number): number => ((x * vw * scale) + (384 - dw) / 2);
      var mapY = (y: number): number => y * vh * scale + (216 - dh) / 2;
    } else {
      ctx.fillStyle = "#39445f";
      ctx.beginPath();
      ctx.arc(192, 100, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#dfe8f7";
      ctx.font = '600 18px "Fredoka", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(placeholder ?? "waiting for camera", 192, 180);
      var mapX = (x: number): number => x * 384;
      var mapY = (y: number): number => y * 216;
    }
    const color = STATE_COLOR[zone];
    const css = "#" + color.toString(16).padStart(6, "0");
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, 108);
    ctx.lineTo(364, 108);
    ctx.stroke();
    ctx.setLineDash([]);
    if (landmarks) {
      ctx.lineCap = "round";
      for (const [a, b] of ARM_BONES) {
        const pa = landmarks[a], pb = landmarks[b];
        if (!pa || !pb || pa.visibility < 0.5 || pb.visibility < 0.5) continue;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(mapX(pa.x), mapY(pa.y));
        ctx.lineTo(mapX(pb.x), mapY(pb.y));
        ctx.stroke();
      }
      const lw = landmarks[15], rw = landmarks[16];
      if (lw && rw && lw.visibility >= 0.5 && rw.visibility >= 0.5) {
        ctx.strokeStyle = css;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(mapX(lw.x), mapY(lw.y));
        ctx.lineTo(mapX(rw.x), mapY(rw.y));
        ctx.stroke();
        for (const w of [lw, rw]) {
          ctx.fillStyle = css;
          ctx.beginPath();
          ctx.arc(mapX(w.x), mapY(w.y), 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#17325c";
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
    }
    this.camTexture.source.update();
    this.camFrame.tint = zone === "dead" ? 0xffffff : color;
  }
}
