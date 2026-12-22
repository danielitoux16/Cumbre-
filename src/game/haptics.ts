// Lightweight haptic adapter compatible with web vibration API and ready for Capacitor Haptics

class HapticsEngine {
  private enabled = true;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private pulse(pattern: number | number[]) {
    if (!this.enabled) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported environments
    }
  }

  public light() {
    this.pulse(12);
  }

  public perfect(combo: number) {
    this.pulse(combo >= 3 ? [14, 24, 18] : 18);
  }

  public milestone() {
    this.pulse([16, 30, 16, 30, 24]);
  }

  public gameOver() {
    this.pulse([45, 35, 60]);
  }
}

export const hapticsEngine = new HapticsEngine();
