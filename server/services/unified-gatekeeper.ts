/**
 * Unified Gatekeeper - Compile Concurrency
 * 
 * Centralized system for:
 * 1. Compile slot allocation (semaphore-based)
 * 2. TTL-based deadlock prevention (auto-release after timeout)
 * 3. Priority queuing (system checks prioritized over regular tasks)
 * 4. Event-driven architecture (eliminates polling overhead)
 * 
 * Replaces the previous dual-gatekeeper pattern with atomic, deadlock-safe operations.
 * Performance: O(1) event notification instead of O(n) polling overhead.
 */

import { Logger } from "@shared/logger";
import { config, getCompileMaxConcurrent } from "../config";
import { cpus } from "node:os";
import { EventEmitter } from "node:events";

// Priority levels for task queuing
export enum TaskPriority {
  HIGH = 0,    // System health checks, cleanup, user interactions
  NORMAL = 1,  // Regular compilations
}

interface CompileSlotEntry {
  priority: TaskPriority;
  acquiredAt: number;
  expiresAt: number;
  owner: string;
}

interface QueuedTask {
  priority: TaskPriority;
  resolver: (release: () => void) => void;
  ownerId: string;
  owner: string;
  createdAt: number;
}

/**
 * Calculate adaptive concurrency based on CPU count
 * Formula: max(1, cpuCount - 1)
 * Examples:
 *   2-core (RasPi):  max(1, 2-1) = 1
 *   4-core desktop:  max(1, 4-1) = 3
 *   8-core workstation: max(1, 8-1) = 7
 *   16-core server:  max(1, 16-1) = 15
 */
function calculateOptimalConcurrency(): number {
  try {
    const numCores = cpus().length;
    return Math.max(1, numCores - 1);
  } catch {
    return 4; // Fallback default
  }
}

export class UnifiedGatekeeper extends EventEmitter {
  private readonly maxCompileConcurrent: number;
  private availableSlots: number;
  private readonly activeSlots: Map<string, CompileSlotEntry> = new Map();
  private compileQueue: QueuedTask[] = [];
  
  // Lock monitoring
  private lockCheckInterval: NodeJS.Timeout | null = null;
  private readonly lockTTL = config.timeouts.gatekeeperLockTTLMs;
  private readonly checkIntervalMs = config.timeouts.gatekeeperLockCheckIntervalMs;
  
  // Queue size limit to prevent unbounded memory growth under extreme load
  private readonly maxQueueSize = config.compilation.gatekeeperMaxQueueSize;
  
  private readonly logger = new Logger("UnifiedGatekeeper");
  
  // Statistics
  private stats = {
    totalCompileSlotRequests: 0,
    expiredLocks: 0,
    deadlocksAvoided: 0,
  };

  constructor(maxConcurrent?: number) {
    super();
    
    // No listener limit: observers of "slot_released" are unbounded
    this.setMaxListeners(0);
    
    // In worker threads, disable gatekeeper since the worker pool controls concurrency
    const isWorkerThread = process.env.COMPILE_GATEKEEPER_DISABLED === "true";
    
    if (isWorkerThread) {
      this.maxCompileConcurrent = Infinity;
      this.availableSlots = Infinity;
      this.logger.info("UnifiedGatekeeper in worker thread (pool-controlled)");
    } else {
      // Priority 1: Explicit env override
      // Priority 2: Constructor parameter
      // Priority 3: CPU-adaptive calculation
      if (maxConcurrent) {
        this.maxCompileConcurrent = maxConcurrent;
      } else {
        this.maxCompileConcurrent = getCompileMaxConcurrent() || calculateOptimalConcurrency();
      }
      
      this.availableSlots = this.maxCompileConcurrent;
      const numCores = cpus().length;
      this.logger.info(
        `UnifiedGatekeeper initialized: max ${this.maxCompileConcurrent} concurrent compiles ` +
        `(${numCores} CPU cores detected, formula: max(1, cores-1))`,
      );
    }
    
    // Start periodic lock expiration check
    this.startLockMonitoring();
  }

  /**
   * Acquire a compile slot with HIGH priority (for user-initiated simulations)
   * Ensures interactive tasks get prompt access
   */
  async acquireCompileSlotHighPriority(owner: string = "simulation-start", onQueued?: () => void): Promise<() => void> {
    return this.acquireCompileSlot(TaskPriority.HIGH, config.timeouts.compileGatekeeperAcquireMs, owner, onQueued);
  }

  /**
   * Acquire a compile slot (internal method used by all priorities)
   */
  async acquireCompileSlot(
    priority: TaskPriority = TaskPriority.NORMAL,
    timeoutMs: number = config.timeouts.compileGatekeeperAcquireMs,
    owner: string = "unknown",
    onQueued?: () => void,
  ): Promise<() => void> {
    this.stats.totalCompileSlotRequests++;
    const ownerId = `${owner}-${Date.now()}-${crypto.randomUUID()}`;

    return new Promise((resolve, reject) => {
      let timeoutHandle: NodeJS.Timeout | null = null;
      
      const grant = () => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        const expiresAt = Date.now() + this.lockTTL;
        const entry: CompileSlotEntry = {
          priority,
          acquiredAt: Date.now(),
          expiresAt,
          owner: ownerId,
        };
        
        this.activeSlots.set(ownerId, entry);
        this.availableSlots--;
        
        this.logger.debug(
          `✓ Compile slot acquired by ${owner} (available: ${this.availableSlots}, active: ${this.activeSlots.size})`,
        );

        // Return release function bound to this owner
        resolve(this.createReleaseFunction(ownerId));
      };

      if (this.availableSlots > 0) {
        // Fast path: slot available
        grant();
      } else {
        // Slow path: queue the request with timeout
        onQueued?.();
        const queuedTask: QueuedTask = {
          priority,
          resolver: (release) => {
            const expiresAt = Date.now() + this.lockTTL;
            const entry: CompileSlotEntry = {
              priority,
              acquiredAt: Date.now(),
              expiresAt,
              owner: ownerId,
            };
            this.activeSlots.set(ownerId, entry);
            this.availableSlots--;
            resolve(release);
          },
          ownerId,
          owner,
          createdAt: Date.now(),
        };

        // Reject if queue is full to prevent unbounded memory growth
        if (this.compileQueue.length >= this.maxQueueSize) {
          reject(new Error(
            `Compile queue full (${this.maxQueueSize} pending). ` +
            `Try again later. Active: ${this.activeSlots.size}, Queued: ${this.compileQueue.length}`,
          ));
          return;
        }

        // Priority-aware insertion (O(n) instead of O(n log n) full sort)
        let insertIdx = this.compileQueue.length;
        for (let i = 0; i < this.compileQueue.length; i++) {
          if (queuedTask.priority < this.compileQueue[i].priority) {
            insertIdx = i;
            break;
          }
        }
        this.compileQueue.splice(insertIdx, 0, queuedTask);
        
        this.logger.debug(
          `⏳ Compile slot queued for ${owner} (queue: ${this.compileQueue.length}, active: ${this.activeSlots.size})`,
        );

        // Timeout handling
        timeoutHandle = setTimeout(() => {
          const idx = this.compileQueue.indexOf(queuedTask);
          if (idx >= 0) {
            this.compileQueue.splice(idx, 1);
            reject(new Error(`Compile slot timeout after ${timeoutMs}ms for ${owner}`));
          }
        }, timeoutMs);

        // Wrap resolver to clear timeout on success
        const originalResolver = queuedTask.resolver;
        queuedTask.resolver = (release) => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          originalResolver(release);
        };
      }
    });
  }

  /**
   * Grant the next task from the compile queue a slot.
   * Called after a slot is released to wake up a waiting requester.
   */
  private _grantNextQueuedSlot(): void {
    if (this.compileQueue.length === 0) return;
    const task = this.compileQueue.shift();
    if (!task) return;
    try {
      task.resolver(this.createReleaseFunction(task.ownerId));
    } catch (err) {
      this.logger.error(
        `Failed to grant queued slot to ${task.owner}: ${err instanceof Error ? err.message : String(err)}`,
      );
      // Slot remains available (already incremented above), try next task
      if (this.compileQueue.length > 0) {
        const next = this.compileQueue.shift();
        if (!next) return;
        try {
          next.resolver(this.createReleaseFunction(next.ownerId));
        } catch {
          // Silently drop — slot stays available
        }
      }
    }
  }

  /**
   * Release a compile slot
   * Emits event for monitoring and triggers next queued task
   */
  private createReleaseFunction(ownerId: string): () => void {
    return () => {
      const entry = this.activeSlots.get(ownerId);
      if (entry) {
        this.activeSlots.delete(ownerId);
        this.availableSlots++;
        this.logger.debug(
          `✓ Compile slot released (available: ${this.availableSlots}, active: ${this.activeSlots.size})`,
        );
        this.emit("slot_released");
        this._grantNextQueuedSlot();
      }
    };
  }

  /**
   * Monitor for expired locks and clean them up automatically
   * Prevents deadlocks caused by crashed processes
   * Hands each freed slot to the next waiter
   */
  private startLockMonitoring(): void {
    if (this.lockCheckInterval) {
      return;
    }

    this.lockCheckInterval = setInterval(() => {
      const now = Date.now();
      let expiredCount = 0;

      // Check compile slots
      for (const [ownerId, slot] of this.activeSlots.entries()) {
        if (slot.expiresAt < now) {
          this.activeSlots.delete(ownerId);
          this.availableSlots++;
          expiredCount++;
          this.logger.warn(`⚠ Compile slot TTL expired for ${slot.owner}, auto-releasing`);
          
          // Emit event to wake up queued tasks
          this.emit("slot_released");
          // Nothing listens for slot_released; hand the freed slot to the next waiter directly.
          this._grantNextQueuedSlot();
        }
      }

      if (expiredCount > 0) {
        this.stats.expiredLocks += expiredCount;
        this.stats.deadlocksAvoided++;
      }
    }, this.checkIntervalMs);
  }

  /**
   * Gracefully stop lock monitoring and cleanup event listeners
   */
  stopLockMonitoring(): void {
    if (this.lockCheckInterval) {
      clearInterval(this.lockCheckInterval);
      this.lockCheckInterval = null;
    }
    
    // Remove all event listeners to prevent memory leaks
    this.removeAllListeners();
  }

  /**
   * Get current gatekeeper statistics for monitoring
   */
  getStats() {
    return {
      maxConcurrentCompiles: this.maxCompileConcurrent,
      availableSlots: this.availableSlots,
      activeCompiles: this.activeSlots.size,
      queuedCompiles: this.compileQueue.length,
      totalCompileRequests: this.stats.totalCompileSlotRequests,
      expiredLocks: this.stats.expiredLocks,
      deadlocksAvoided: this.stats.deadlocksAvoided,
    };
  }

  /**
   * Reset gatekeeper state (for testing)
   * Removes all event listeners to prevent memory leaks
   */
  reset(): void {
    this.activeSlots.clear();
    this.compileQueue = [];
    this.availableSlots = this.maxCompileConcurrent;
    this.stats = {
      totalCompileSlotRequests: 0,
      expiredLocks: 0,
      deadlocksAvoided: 0,
    };
    
    // Remove all event listeners to prevent memory leaks
    this.removeAllListeners();
    
    this.logger.info("UnifiedGatekeeper reset");
  }
}

/**
 * Global singleton instance
 */
let unifiedGatekeeperInstance: UnifiedGatekeeper | null = null;

export function getUnifiedGatekeeper(maxConcurrent?: number): UnifiedGatekeeper {
  unifiedGatekeeperInstance ??= new UnifiedGatekeeper(maxConcurrent);
  return unifiedGatekeeperInstance;
}

/**
 * Drops the singleton and stops its lock monitoring, so each test starts with a fresh gatekeeper.
 * @internal
 */
export function resetUnifiedGatekeeper(): void {
  const instance = unifiedGatekeeperInstance;
  if (instance) {
    instance.stopLockMonitoring();
  }
  unifiedGatekeeperInstance = null;
}
