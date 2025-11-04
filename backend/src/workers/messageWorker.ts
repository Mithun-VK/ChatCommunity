/* eslint-disable @typescript-eslint/no-explicit-any */
// src/workers/messageWorker.ts
import { Worker } from 'worker_threads';
import path from 'path';
import { fileURLToPath } from 'url';

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Type-safe task structure for worker threads
 */
interface WorkerTask {
  id: string;
  type: string;
  payload: any;
}

/**
 * Type-safe result from worker
 */
interface WorkerResult {
  id: string;
  success: boolean;
  data?: any;
  error?: string;
}

/**
 * Type-safe queue item with proper function types
 */
interface QueueItem {
  task: WorkerTask;
  resolve: (value: WorkerResult) => void;
  reject: (reason?: Error) => void;
  timeout: NodeJS.Timeout;
}

/**
 * Enhanced Worker type with busy flag
 */
interface BusyWorker extends Worker {
  busy?: boolean;
  currentTaskId?: string;
}

/**
 * Worker Pool Manager - Thread-safe worker management
 * Implements thread pool pattern from OS concepts
 */
export class WorkerPool {
  private workers: BusyWorker[] = [];
  private queue: QueueItem[] = [];
  private taskMap: Map<string, QueueItem> = new Map();
  private poolSize: number;
  private taskTimeout: number = 30000; // 30 seconds
  private taskCounter: number = 0;
  private devMode: boolean = process.env.NODE_ENV !== 'production';

  constructor(poolSize: number = 4) {
    this.poolSize = Math.max(1, Math.min(poolSize, 16));
    this.initializeWorkers();
  }

  /**
   * Get the correct worker file path
   */
  private getWorkerPath(): string {
    if (this.devMode) {
      // During development, use compiled dist/
      return path.resolve(
        __dirname,
        '../../dist/workers/messageProcessing.js'
      );
    } else {
      // In production, use dist/
      return path.resolve(
        __dirname,
        '../workers/messageProcessing.js'
      );
    }
  }

  /**
   * Initialize worker threads
   */
  private initializeWorkers(): void {
    const workerPath = this.getWorkerPath();
    console.log(`📂 Loading workers from: ${workerPath}`);

    for (let i = 0; i < this.poolSize; i++) {
      try {
        const worker = new Worker(workerPath) as BusyWorker;

        worker.busy = false;
        worker.currentTaskId = undefined;

        worker.on('message', (result: WorkerResult) => {
          this.handleWorkerMessage(worker, result);
        });

        worker.on('error', (error: Error) => {
          console.error(`❌ Worker ${i} error:`, error.message);
          this.handleWorkerError(worker, error);
        });

        worker.on('exit', (code: number) => {
          if (code !== 0) {
            console.warn(`⚠️  Worker ${i} exited with code ${code}`);
            this.restartWorker(i);
          }
        });

        this.workers.push(worker);
        console.log(`✅ Worker ${i} initialized`);
      } catch (error) {
        console.error(`❌ Failed to initialize worker ${i}:`, error);
      }
    }

    console.log(`🚀 Worker pool initialized with ${this.poolSize} workers`);
  }

  /**
   * Execute a task with type-safe promise handling
   */
  async executeTask(task: WorkerTask): Promise<WorkerResult> {
    return new Promise<WorkerResult>((resolve, reject) => {
      const taskId = `task-${++this.taskCounter}-${Date.now()}`;
      task.id = taskId;

      const timeout = setTimeout(() => {
        this.taskMap.delete(taskId);
        reject(
          new Error(
            `Task ${taskId} exceeded timeout of ${this.taskTimeout}ms`
          )
        );
      }, this.taskTimeout);

      const queueItem: QueueItem = {
        task,
        resolve,
        reject,
        timeout,
      };

      this.taskMap.set(taskId, queueItem);
      this.queue.push(queueItem);

      this.processQueue();
    });
  }

  /**
   * Process queue of pending tasks
   */
  private processQueue(): void {
    if (this.queue.length === 0) return;

    const availableWorker = this.workers.find(
      (worker): worker is BusyWorker => !worker.busy
    );

    if (!availableWorker) {
      return;
    }

    const queueItem = this.queue.shift();
    if (!queueItem) return;

    availableWorker.busy = true;
    availableWorker.currentTaskId = queueItem.task.id;

    try {
      availableWorker.postMessage(queueItem.task);
    } catch (error) {
      queueItem.reject(
        new Error(
          `Failed to post message to worker: ${error instanceof Error ? error.message : String(error)}`
        )
      );
      availableWorker.busy = false;
      this.processQueue();
    }
  }

  /**
   * Handle message from worker
   */
  private handleWorkerMessage(
    worker: BusyWorker,
    result: WorkerResult
  ): void {
    const taskId = result.id;
    const queueItem = this.taskMap.get(taskId);

    if (queueItem) {
      clearTimeout(queueItem.timeout);
      this.taskMap.delete(taskId);

      if (result.success) {
        queueItem.resolve(result);
      } else {
        queueItem.reject(
          new Error(result.error || 'Worker task failed')
        );
      }
    }

    worker.busy = false;
    worker.currentTaskId = undefined;
    this.processQueue();
  }

  /**
   * Handle errors from worker
   */
  private handleWorkerError(worker: BusyWorker, error: Error): void {
    const taskId = worker.currentTaskId;

    if (taskId) {
      const queueItem = this.taskMap.get(taskId);
      if (queueItem) {
        clearTimeout(queueItem.timeout);
        this.taskMap.delete(taskId);
        queueItem.reject(error);
      }
    }

    worker.busy = false;
    worker.currentTaskId = undefined;

    this.processQueue();
  }

  /**
   * Restart failed worker
   */
  private restartWorker(index: number): void {
    try {
      const workerPath = this.getWorkerPath();
      const worker = new Worker(workerPath) as BusyWorker;

      worker.busy = false;

      worker.on('message', (result: WorkerResult) => {
        this.handleWorkerMessage(worker, result);
      });

      worker.on('error', (error: Error) => {
        this.handleWorkerError(worker, error);
      });

      this.workers[index] = worker;
      console.log(`🔄 Worker ${index} restarted`);
      this.processQueue();
    } catch (error) {
      console.error(`❌ Failed to restart worker ${index}:`, error);
    }
  }

  /**
   * Get pool statistics
   */
  getStats(): {
    totalWorkers: number;
    busyWorkers: number;
    queuedTasks: number;
    pendingTasks: number;
  } {
    return {
      totalWorkers: this.poolSize,
      busyWorkers: this.workers.filter((w) => w.busy).length,
      queuedTasks: this.queue.length,
      pendingTasks: this.taskMap.size,
    };
  }

  /**
   * Gracefully shutdown worker pool
   */
  async shutdown(): Promise<void> {
    console.log('🛑 Shutting down worker pool...');

    for (const item of this.queue) {
      clearTimeout(item.timeout);
      item.reject(new Error('Worker pool shutting down'));
    }
    this.queue = [];

    let terminatedCount = 0;
    for (const worker of this.workers) {
      try {
        await worker.terminate();
        terminatedCount++;
      } catch (error) {
        console.error('❌ Error terminating worker:', error);
      }
    }

    this.workers = [];
    this.taskMap.clear();

    console.log(
      `✅ Worker pool shutdown complete (${terminatedCount}/${this.poolSize} workers terminated)`
    );
  }
}

// Global instance
export const messageWorkerPool = new WorkerPool(4);
