/* eslint-disable @typescript-eslint/no-explicit-any */
// src/lib/mutex.ts
import { EventEmitter } from 'events';

/**
 * Mutex - Binary semaphore for mutual exclusion
 * Implements OS-level synchronization primitive
 */
export class Mutex extends EventEmitter {
  private locked: boolean = false;
  private waitQueue: Array<() => void> = [];

  /**
   * Acquire mutex lock
   */
  async lock(): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      return;
    }

    return new Promise((resolve) => {
      this.waitQueue.push(() => {
        this.locked = true;
        resolve();
      });
    });
  }

  /**
   * Release mutex lock
   */
  unlock(): void {
    if (this.waitQueue.length > 0) {
      const next = this.waitQueue.shift();
      if (next) {
        next();
      }
    } else {
      this.locked = false;
    }
  }

  /**
   * Execute function with automatic lock/unlock
   */
  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    await this.lock();
    try {
      return await fn();
    } finally {
      this.unlock();
    }
  }

  /**
   * Check if mutex is locked
   */
  isLocked(): boolean {
    return this.locked;
  }

  /**
   * Get waiting queue size
   */
  getQueueSize(): number {
    return this.waitQueue.length;
  }
}

// Global mutex instance for shared resources
export const globalMutex = new Mutex();
