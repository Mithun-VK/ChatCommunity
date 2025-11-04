/* eslint-disable @typescript-eslint/no-explicit-any */
// src/lib/messageQueue.ts
import { EventEmitter } from 'events';

/**
 * Type-safe message structure
 */
interface QueuedMessage {
  id: string;
  data: any;
  timestamp: number;
  priority: number;
  retries: number;
}

/**
 * Queue statistics interface
 */
interface QueueStats {
  queued: number;
  processing: number;
  maxConcurrent: number;
  totalProcessed: number;
  totalFailed: number;
  averageProcessTime: number;
  oldestMessageAge: number;
}

/**
 * Callback function signature for message processing
 */
type ProcessCallback = (error?: Error) => void;

/**
 * Message Queue - Producer-Consumer Pattern with Priority Scheduling
 * Implements OS queue concepts (priority queues, scheduling)
 */
export class MessageQueue extends EventEmitter {
  private queue: QueuedMessage[] = [];
  private processing: boolean = false;
  private maxConcurrent: number;
  private activeProcesses: number = 0;
  private totalProcessed: number = 0;
  private totalFailed: number = 0;
  private processingTimes: number[] = [];
  private maxRetries: number = 3;
  private maxQueueSize: number = 10000;
  private monitoringInterval: NodeJS.Timeout | null = null;
  private drainResolve: (() => void) | null = null;

  constructor(maxConcurrent: number = 5) {
    super();
    this.maxConcurrent = Math.max(1, Math.min(maxConcurrent, 20));
    this.setupMonitoring();
  }

  /**
   * Enqueue a message with automatic ID generation
   */
  enqueue(message: any, priority: number = 0): string {
    // Check queue size limit
    if (this.queue.length >= this.maxQueueSize) {
      const error = new Error('Queue size limit exceeded');
      this.emit('error', error);
      throw error;
    }

    const messageId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

    const queuedMessage: QueuedMessage = {
      id: messageId,
      data: message,
      timestamp: Date.now(),
      priority,
      retries: 0,
    };

    this.queue.push(queuedMessage);

    // Sort by priority (higher priority first)
    this.queue.sort((a, b) => b.priority - a.priority);

    // Emit queued event
    this.emit('enqueued', { messageId, priority });

    // Try to process
    this.process().catch((error: any) => {
      console.error('Queue processing error:', error);
      this.emit('error', error);
    });

    return messageId;
  }

  /**
   * Process queue with concurrency control
   */
  private async process(): Promise<void> {
    if (this.processing) return;

    this.processing = true;

    try {
      while (
        this.queue.length > 0 &&
        this.activeProcesses < this.maxConcurrent
      ) {
        const queuedMessage = this.queue.shift();
        if (!queuedMessage) break;

        this.activeProcesses++;

        // Process message asynchronously without blocking queue
        this.processMessage(queuedMessage).catch((error: any) => {
          console.error(
            `Error processing message ${queuedMessage.id}:`,
            error
          );
          this.handleProcessingError(queuedMessage, error);
        });
      }
    } finally {
      this.processing = false;
    }
  }

  /**
   * Process individual message with error handling
   */
  private async processMessage(queuedMessage: QueuedMessage): Promise<void> {
    const startTime = Date.now();

    try {
      // Emit process event and wait for handler
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(
            new Error(`Message processing timeout: ${queuedMessage.id}`)
          );
        }, 30000); // 30 second timeout

        const callback: ProcessCallback = (error?: Error) => {
          clearTimeout(timeout);

          if (error) {
            reject(error);
          } else {
            resolve();
          }
        };

        this.emit('process', queuedMessage.data, callback);
      });

      // Record success
      const processingTime = Date.now() - startTime;
      this.recordProcessingTime(processingTime);
      this.totalProcessed++;

      this.emit('processed', {
        messageId: queuedMessage.id,
        processingTime,
      });
    } finally {
      this.activeProcesses--;

      // Continue processing queue
      if (this.queue.length > 0) {
        this.process().catch((error: any) => {
          console.error('Queue processing error:', error);
          this.emit('error', error);
        });
      }

      // Check if drain is waiting
      if (this.drainResolve && this.queue.length === 0 && this.activeProcesses === 0) {
        const resolve = this.drainResolve;
        this.drainResolve = null;
        resolve();
      }
    }
  }

  /**
   * Handle processing errors with retry logic
   */
  private handleProcessingError(
    queuedMessage: QueuedMessage,
    error: Error
  ): void {
    queuedMessage.retries++;
    this.totalFailed++;

    if (queuedMessage.retries < this.maxRetries) {
      // Requeue with lower priority
      console.warn(
        `Retrying message ${queuedMessage.id} (attempt ${queuedMessage.retries}/${this.maxRetries})`
      );

      queuedMessage.priority = Math.max(0, queuedMessage.priority - 1);
      this.queue.push(queuedMessage);

      this.emit('retry', {
        messageId: queuedMessage.id,
        attempt: queuedMessage.retries,
        error: error.message,
      });
    } else {
      // Give up after max retries
      console.error(
        `Message ${queuedMessage.id} failed after ${this.maxRetries} retries`
      );

      this.emit('failed', {
        messageId: queuedMessage.id,
        error: error.message,
      });
    }

    // Re-sort by priority
    this.queue.sort((a, b) => b.priority - a.priority);

    // Continue processing
    if (this.activeProcesses < this.maxConcurrent && this.queue.length > 0) {
      this.process().catch((error: any) => {
        console.error('Queue processing error:', error);
        this.emit('error', error);
      });
    }
  }

  /**
   * Record processing time for metrics
   */
  private recordProcessingTime(time: number): void {
    this.processingTimes.push(time);

    // Keep only last 1000 measurements
    if (this.processingTimes.length > 1000) {
      this.processingTimes.shift();
    }
  }

  /**
   * Get current queue statistics
   */
  getStats(): QueueStats {
    const averageProcessTime =
      this.processingTimes.length > 0
        ? this.processingTimes.reduce((a, b) => a + b, 0) /
          this.processingTimes.length
        : 0;

    const oldestMessageAge =
      this.queue.length > 0 ? Date.now() - this.queue[0]!.timestamp : 0;

    return {
      queued: this.queue.length,
      processing: this.activeProcesses,
      maxConcurrent: this.maxConcurrent,
      totalProcessed: this.totalProcessed,
      totalFailed: this.totalFailed,
      averageProcessTime: Math.round(averageProcessTime * 100) / 100,
      oldestMessageAge,
    };
  }

  /**
   * Get detailed queue information
   */
  getQueueInfo(): any {
    return {
      stats: this.getStats(),
      messages: this.queue.map((msg) => ({
        id: msg.id,
        priority: msg.priority,
        retries: msg.retries,
        age: Date.now() - msg.timestamp,
      })),
      recentProcessingTimes: this.processingTimes.slice(-10),
    };
  }

  /**
   * Clear queue (WARNING: destructive operation)
   */
  clear(): number {
    const count = this.queue.length;
    this.queue = [];
    this.emit('cleared', { count });
    return count;
  }

  /**
   * Pause queue processing
   */
  pause(): void {
    this.processing = true;
    this.emit('paused');
  }

  /**
   * Resume queue processing
   */
  resume(): void {
    this.processing = false;
    this.emit('resumed');
    this.process().catch((error: any) => {
      console.error('Queue processing error:', error);
      this.emit('error', error);
    });
  }

  /**
   * Set max concurrent processes
   */
  setMaxConcurrent(maxConcurrent: number): void {
    this.maxConcurrent = Math.max(1, Math.min(maxConcurrent, 20));
    this.emit('config-changed', { maxConcurrent: this.maxConcurrent });
  }

  /**
   * Setup monitoring and auto-scaling
   */
  private setupMonitoring(): void {
    // Monitor queue depth and auto-scale if needed
    this.monitoringInterval = setInterval(() => {
      const stats = this.getStats();

      // Auto-scale: increase concurrency if queue is growing
      if (
        stats.queued > stats.maxConcurrent * 5 &&
        stats.maxConcurrent < 20
      ) {
        const newMax = Math.min(stats.maxConcurrent + 1, 20);
        this.setMaxConcurrent(newMax);
        console.log(`📈 Auto-scaled concurrency to ${newMax}`);
      }

      // Auto-scale down: decrease if queue is empty
      if (stats.queued === 0 && stats.maxConcurrent > 5) {
        const newMax = Math.max(stats.maxConcurrent - 1, 5);
        this.setMaxConcurrent(newMax);
        console.log(`📉 Auto-scaled concurrency down to ${newMax}`);
      }

      // Emit metrics event
      this.emit('metrics', stats);
    }, 5000);
  }

  /**
   * Drain queue - wait for all messages to be processed
   */
  async drain(): Promise<void> {
    return new Promise<void>((resolve) => {
      if (this.queue.length === 0 && this.activeProcesses === 0) {
        resolve();
        return;
      }

      this.drainResolve = resolve;

      const checkDrain = setInterval(() => {
        if (this.queue.length === 0 && this.activeProcesses === 0) {
          clearInterval(checkDrain);
          if (this.drainResolve) {
            const resolve = this.drainResolve;
            this.drainResolve = null;
            resolve();
          }
        }
      }, 100);
    });
  }

  /**
   * Shutdown queue gracefully
   */
  async shutdown(): Promise<void> {
    console.log('🛑 Shutting down message queue...');

    // Clear monitoring interval
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }

    // Stop accepting new messages
    this.pause();

    // Wait for pending messages
    try {
      await this.drain();
    } catch (error) {
      console.error('Error during drain:', error);
    }

    // Clear remaining queue
    const remaining = this.clear();

    console.log(
      `✅ Queue shutdown complete. Discarded ${remaining} messages.`
    );

    // Remove all listeners
    this.removeAllListeners();
  }

  /**
   * Get queue size
   */
  size(): number {
    return this.queue.length;
  }

  /**
   * Check if queue is empty
   */
  isEmpty(): boolean {
    return this.queue.length === 0 && this.activeProcesses === 0;
  }

  /**
   * Get active process count
   */
  getActiveProcesses(): number {
    return this.activeProcesses;
  }

  /**
   * Get total statistics (lifetime metrics)
   */
  getTotalStats(): {
    totalProcessed: number;
    totalFailed: number;
    successRate: number;
  } {
    const total = this.totalProcessed + this.totalFailed;
    return {
      totalProcessed: this.totalProcessed,
      totalFailed: this.totalFailed,
      successRate: total > 0 ? (this.totalProcessed / total) * 100 : 0,
    };
  }
}
