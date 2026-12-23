import { DollView, loadDollArt } from "./art/dollView.ts";
import { resolveBootMode } from "./boot.ts";
import { DollController } from "./game/doll-controller.ts";
import { fixturePoseFromSearch } from "./game/fixture-pose.ts";
import { BrowserCamera } from "./camera.ts";
import { isDebugEnabled } from "./debug.ts";
import { DebugSkeleton } from "./debug-skeleton.ts";
import { installSameOriginGuard } from "@webcam-games/net";
import { mountStage } from "./stage.ts";
import { LocalPoseDetector } from "./tracking/pose-landmarker.ts";
import { TrackingSession } from "./tracking/session.ts";

installSameOriginGuard(window.location.origin);

const videoElement = document.querySelector<HTMLVideoElement>("#camera");
const stageElement = document.querySelector<HTMLElement>("#stage");

if (!videoElement || !stageElement) {
  throw new Error("Messy Monkeys is missing #camera or #stage");
}

const debug = isDebugEnabled(window.location.search);

async function main(video: HTMLVideoElement, stage: HTMLElement): Promise<void> {
  const app = await mountStage(stage);
  const doll = new DollController();
  let dollView: DollView | null = null;
  try {
    const art = await loadDollArt();
    dollView = new DollView(app, art.manifest, art.textures);
  } catch (error) {
    console.warn("Doll art unavailable; staying on the zoo.", error);
  }
  const fixturePose = fixturePoseFromSearch(window.location.search, import.meta.env.DEV);
  const overlay = debug ? new DebugSkeleton(app) : null;
  const mode = await resolveBootMode(new BrowserCamera(video));

  let session: TrackingSession | null = null;
  if (mode === "tracking") {
    try {
      const detector = await LocalPoseDetector.create(video);
      session = new TrackingSession(video, detector);
    } catch (error) {
      console.warn("Pose tracking unavailable; staying on the zoo.", error);
      releaseCamera(video);
    }
  }

  app.ticker.add(() => {
    const skeleton = session ? session.tick(performance.now()) : null;
    const stageSize = { width: app.renderer.width, height: app.renderer.height };
    const landmarks = fixturePose ?? skeleton?.landmarks ?? null;
    dollView?.draw(doll.update(landmarks, stageSize));
    overlay?.draw(skeleton, app.renderer.width, app.renderer.height);
  });
}

function releaseCamera(element: HTMLVideoElement): void {
  const stream = element.srcObject;
  if (stream instanceof MediaStream) {
    for (const track of stream.getTracks()) track.stop();
  }
  element.srcObject = null;
}

void main(videoElement, stageElement);
