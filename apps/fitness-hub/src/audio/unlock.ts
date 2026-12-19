/** Tracks whether the audio context may play, and whether to show the sound prompt. */
export class UnlockState {
  unlocked: boolean;
  private gestured = false;

  constructor(initialState: string) {
    this.unlocked = initialState === "running";
  }

  /** A user gesture happened; the caller resumes the context. Optimistically unlocked until the state says otherwise. */
  gesture(): void {
    this.gestured = true;
    this.unlocked = true;
  }

  contextState(state: string): void {
    this.unlocked = state === "running";
    if (this.unlocked) this.gestured = true;
  }

  /** The "press OK for sound" prompt shows only while locked, on the title screen. */
  showPrompt(phase: string): boolean {
    return !this.unlocked && phase === "title";
  }

  get triedGesture(): boolean {
    return this.gestured;
  }
}

/** True for a key that toggles mute. */
export function isMuteKey(key: string): boolean {
  return key === "m" || key === "M";
}
