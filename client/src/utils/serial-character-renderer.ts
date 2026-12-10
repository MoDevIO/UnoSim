/**
 * SerialCharacterRenderer
 *
 * Renders incoming serial data at the configured baud rate to mimic a real
 * Arduino Serial Monitor.
 *
 * Behaviour:
 * - Queue-based streaming, driven by requestAnimationFrame.
 * - One byte takes 10 bit times (start, 8 data, stop bit). On each frame every
 *   character whose time has elapsed is emitted as one block, so 9600 baud
 *   yields about 960 characters per second regardless of the frame rate.
 * - Without a baud rate everything is emitted immediately.
 * - start() and resume() reset the clock, so a pause causes no catch-up burst.
 * - The queue keeps at most 50,000 characters; older ones are dropped.
 */

export class SerialCharacterRenderer {
  private queue: string = "";
  private paused: boolean = false;
  private baudrate: number | undefined;
  private lastCharTime: number = 0;
  private rafId: number | null = null;
  private readonly onChar: (char: string) => void;
  private static readonly MAX_QUEUE_SIZE = 50000; // ~50KB safety limit

  constructor(onChar: (char: string) => void) {
    this.onChar = onChar;
  }

  /**
   * Enqueue data for character-by-character rendering
   */
  enqueue(data: string): void {
    // Append new data to queue
    this.queue += data;
    
    // Enforce memory limit: Keep only last MAX_QUEUE_SIZE chars
    if (this.queue.length > SerialCharacterRenderer.MAX_QUEUE_SIZE) {
      const excess = this.queue.length - SerialCharacterRenderer.MAX_QUEUE_SIZE;
      this.queue = this.queue.slice(excess); // Drop oldest chars
    }
    
    // Start rendering if not already running and not paused
    if (!this.rafId && !this.paused && this.queue.length > 0) {
      this.start();
    }
  }

  /**
   * Set baudrate (affects rendering speed)
   */
  setBaudrate(baud: number | undefined): void {
    this.baudrate = baud;
  }

  /**
   * Pause character rendering
   */
  pause(): void {
    this.paused = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Resume character rendering
   */
  resume(): void {
    this.paused = false;
    if (this.queue.length > 0 && this.rafId === null) {
      this.start();
    }
  }

  /**
   * Clear queue and stop rendering
   */
  clear(): void {
    this.queue = "";
    this.pause();
  }

  /**
   * Get current queue length (for debugging/UI feedback)
   */
  getQueueLength(): number {
    return this.queue.length;
  }

  /**
   * Check if renderer is currently active
   */
  isActive(): boolean {
    return this.rafId !== null;
  }

  /**
   * Destroy renderer and cleanup
   */
  destroy(): void {
    this.clear();
  }

  private start(): void {
    if (this.rafId !== null) return;
    this.lastCharTime = performance.now();
    this.rafId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    // Stop if paused or queue empty
    if (this.paused || this.queue.length === 0) {
      this.rafId = null;
      return;
    }

    const now = performance.now();
    const elapsed = now - this.lastCharTime;
    const msPerChar = this.calculateMsPerChar();

    // Emit every character whose transmission time has elapsed. At low baud
    // rates this is at most one character per frame, at 9600 baud and above
    // several characters per frame, so the output keeps the real byte rate.
    if (msPerChar === 0) {
      this.emit(this.queue.length);
      this.lastCharTime = now;
    } else {
      const due = Math.min(Math.floor(elapsed / msPerChar), this.queue.length);
      if (due > 0) {
        this.emit(due);
        // Keep the fractional remainder so the rate does not drift.
        this.lastCharTime += due * msPerChar;
      }
    }

    // Continue if queue has more data
    if (this.queue.length > 0) {
      this.rafId = requestAnimationFrame(() => this.tick());
    } else {
      this.rafId = null;
    }
  }

  private emit(count: number): void {
    const batch = this.queue.slice(0, count);
    this.queue = this.queue.slice(count);
    if (batch.length > 0) {
      this.onChar(batch);
    }
  }

  private calculateMsPerChar(): number {
    if (!this.baudrate) {
      return 0; // Immediate rendering when baudrate not set
    }

    // Baud = bits/second
    // Serial frame: 1 start bit + 8 data bits + 1 stop bit = 10 bits per byte
    const bytesPerSecond = this.baudrate / 10;
    const secondsPerByte = 1 / bytesPerSecond;
    const msPerByte = secondsPerByte * 1000;

    // Minimum 0.1ms to avoid excessive RAF calls at very high bauds
    return Math.max(0.1, msPerByte);
  }
}
