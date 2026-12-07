/**
 * Performance Benchmark for Event-Driven UnifiedGatekeeper
 * 
 * Demonstrates the elimination of polling overhead (O(n) -> O(1))
 * Tests with high contention scenarios (100 queued compile tasks)
 */

import { describe, it, expect } from "vitest";
import { UnifiedGatekeeper } from "../../../server/services/unified-gatekeeper";

describe("UnifiedGatekeeper - Performance Benchmarks", () => {
  describe("Compile Slot Event-Driven Architecture", () => {
    it("should handle 100 queued compile tasks efficiently", async () => {
      const gk = new UnifiedGatekeeper(2);
      const numTasks = 100;

      // Fill both slots
      const blocker1 = await gk.acquireCompileSlot();
      const blocker2 = await gk.acquireCompileSlot();

      // Queue 100 tasks
      const startTime = Date.now();
      const queuedTasks = Array.from({ length: numTasks }, (_, _i) =>
        gk.acquireCompileSlot().then(release => {
          setTimeout(release, 1); // Quick release
        })
      );

      // Release blockers to start processing
      blocker1();
      blocker2();

      await Promise.all(queuedTasks);
      const elapsedMs = Date.now() - startTime;

      // Should complete rapidly without polling overhead
      expect(elapsedMs).toBeLessThan(2000);

      gk.stopLockMonitoring();
    });

    it("should emit slot_released events on release", async () => {
      const gk = new UnifiedGatekeeper(1);

      let eventCount = 0;
      gk.on("slot_released", () => {
        eventCount++;
      });

      const release = await gk.acquireCompileSlot();
      release();

      // Wait for event
      await new Promise(r => setTimeout(r, 10));

      expect(eventCount).toBe(1);

      gk.stopLockMonitoring();
    });
  });
});
