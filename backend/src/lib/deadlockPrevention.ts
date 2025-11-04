/* eslint-disable @typescript-eslint/no-explicit-any */
// src/lib/deadlockPrevention.ts
import { EventEmitter } from 'events';

interface LockRequest {
  resourceId: string;
  resolve: () => void;
  reject: (error: Error) => void;
  timestamp: number;
}

export class ResourceManager extends EventEmitter {
  private lockOrder: Map<string, number> = new Map();
  private nextOrder: number = 0;
  private acquiredLocks: Map<string, boolean> = new Map();
  private lockWaitQueues: Map<string, LockRequest[]> = new Map();
  private deadlockDetectionInterval: NodeJS.Timeout | null = null; // Changed from NodeJS.Timer
  private lockTimeout: number = 5000; // 5 second timeout to prevent deadlocks
  private lockTimeouts: Map<string, NodeJS.Timeout> = new Map(); // Store individual lock timeouts

  constructor() {
    super();
    this.startDeadlockDetection();
  }

  /**
   * Acquire multiple locks in a sorted order to prevent circular waits
   * This implements the Banker's Algorithm concept from OS
   */
  async acquireLocks(resourceIds: string[]): Promise<void> {
    // Sort by lock order to prevent circular waits (Deadlock Prevention)
    const sorted = resourceIds.sort(
      (a, b) => 
        (this.lockOrder.get(a) ?? Infinity) - 
        (this.lockOrder.get(b) ?? Infinity)
    );

    // Register lock orders if new resources
    for (const id of sorted) {
      if (!this.lockOrder.has(id)) {
        this.lockOrder.set(id, this.nextOrder++);
      }
    }

    // Acquire locks sequentially to prevent deadlocks
    const acquiredLocks: string[] = [];
    
    try {
      for (const resourceId of sorted) {
        await this.acquire(resourceId);
        acquiredLocks.push(resourceId);
      }
    } catch (error) {
      // Rollback: Release all acquired locks if any acquisition fails
      await this.releaseLocks(acquiredLocks);
      throw new Error(
        `Failed to acquire lock on resource. Rolled back ${acquiredLocks.length} locks: ${error}`
      );
    }
  }

  /**
   * Acquire a single lock with timeout to prevent indefinite blocking
   */
  private acquire(resourceId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // If lock is free, acquire immediately
      if (!this.acquiredLocks.get(resourceId)) {
        this.acquiredLocks.set(resourceId, true);
        resolve();
        return;
      }

      // Otherwise, queue the request
      const lockRequest: LockRequest = {
        resourceId,
        resolve,
        reject,
        timestamp: Date.now(),
      };

      if (!this.lockWaitQueues.has(resourceId)) {
        this.lockWaitQueues.set(resourceId, []);
      }

      this.lockWaitQueues.get(resourceId)!.push(lockRequest);

      // Set timeout to prevent indefinite waiting (Starvation Prevention)
      const timeoutId = setTimeout(() => {
        const queue = this.lockWaitQueues.get(resourceId);
        if (queue) {
          const index = queue.indexOf(lockRequest);
          if (index > -1) {
            queue.splice(index, 1);
          }
        }
        reject(
          new Error(
            `Lock acquisition timeout for resource: ${resourceId}`
          )
        );
      }, this.lockTimeout);

      // Store timeout ID for cleanup - correctly typed as NodeJS.Timeout
      (lockRequest as any).timeoutId = timeoutId;
    });
  }

  /**
   * Release a single lock and process the next waiting request
   */
  async releaseLock(resourceId: string): Promise<void> {
    this.acquiredLocks.set(resourceId, false);

    const waitQueue = this.lockWaitQueues.get(resourceId);
    
    if (waitQueue && waitQueue.length > 0) {
      const nextRequest = waitQueue.shift()!;
      const timeoutId = (nextRequest as any).timeoutId as NodeJS.Timeout;
      
      if (timeoutId) {
        clearTimeout(timeoutId); // Now properly typed
      }
      
      this.acquiredLocks.set(resourceId, true);
      nextRequest.resolve();
    }
  }

  /**
   * Release multiple locks atomically
   */
  async releaseLocks(resourceIds: string[]): Promise<void> {
    for (const resourceId of resourceIds) {
      await this.releaseLock(resourceId);
    }
  }

  /**
   * Execute a function with automatic lock acquisition and release
   * Similar to try-finally pattern for resource safety
   */
  async withLocks<T>(
    resourceIds: string[],
    fn: () => Promise<T>
  ): Promise<T> {
    await this.acquireLocks(resourceIds);
    
    try {
      return await fn();
    } finally {
      // Sort in reverse to release in opposite order (LIFO)
      const sorted = [...resourceIds].sort(
        (a, b) => 
          (this.lockOrder.get(b) ?? 0) - 
          (this.lockOrder.get(a) ?? 0)
      );
      await this.releaseLocks(sorted);
    }
  }

  /**
   * Detect potential deadlocks by monitoring lock wait times
   * Implements timeout-based deadlock detection
   */
  private startDeadlockDetection(): void {
    this.deadlockDetectionInterval = setInterval(() => {
      const now = Date.now();
      const deadlockThreshold = this.lockTimeout * 0.8; // 80% of timeout

      for (const [resourceId, queue] of this.lockWaitQueues) {
        for (const request of queue) {
          const waitTime = now - request.timestamp;
          
          if (waitTime > deadlockThreshold) {
            this.emit('potential-deadlock', {
              resourceId,
              waitTime,
              threshold: deadlockThreshold,
            });

            console.warn(
              `⚠️  Potential deadlock detected on resource: ${resourceId}`,
              `Wait time: ${waitTime}ms`
            );
          }
        }
      }
    }, 1000);
  }

  /**
   * Get current lock statistics for monitoring
   */
  getStats(): {
    totalResources: number;
    lockedResources: number;
    waitingRequests: number;
    averageWaitTime: number;
  } {
    let totalWaiting = 0;
    let totalWaitTime = 0;
    const now = Date.now();

    for (const queue of this.lockWaitQueues.values()) {
      for (const request of queue) {
        totalWaiting++;
        totalWaitTime += now - request.timestamp;
      }
    }

    return {
      totalResources: this.lockOrder.size,
      lockedResources: Array.from(this.acquiredLocks.values()).filter(
        (locked) => locked
      ).length,
      waitingRequests: totalWaiting,
      averageWaitTime: totalWaiting > 0 ? totalWaitTime / totalWaiting : 0,
    };
  }

  /**
   * Cleanup resources - now with proper type handling
   */
  destroy(): void {
    if (this.deadlockDetectionInterval) {
      clearInterval(this.deadlockDetectionInterval); // Now properly typed as NodeJS.Timeout
      this.deadlockDetectionInterval = null;
    }

    // Clear all pending lock timeouts
    for (const timeoutId of this.lockTimeouts.values()) {
      clearTimeout(timeoutId);
    }
    this.lockTimeouts.clear();

    // Clear event listeners
    this.removeAllListeners();
  }
}

// Global instance
export const resourceManager = new ResourceManager();
