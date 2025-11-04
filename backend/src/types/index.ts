/* eslint-disable @typescript-eslint/no-explicit-any */
// src/types/index.ts
/**
 * Type definitions for multithreaded chat server
 * Implements OS-level abstractions and type safety
 */

/**
 * Worker Task - represents work to be processed by thread pool
 */
export interface WorkerTask {
  id: string;
  type: 'PROCESS_MESSAGE' | 'ENCRYPT_MESSAGE' | 'VALIDATE_MESSAGE' | 'ANALYTICS';
  payload: any;
  priority?: number;
  retries?: number;
  createdAt?: number;
}

/**
 * Worker Result - response from worker thread
 */
export interface WorkerResult {
  id: string;
  success: boolean;
  data?: any;
  error?: string;
  processingTime?: number;
  workerId?: number;
}

/**
 * Chat Room - represents a conversation space
 */
export interface ChatRoom {
  id: string;
  name: string;
  description?: string;
  activeUsers: number;
  priority: number;
  messages: ChatMessage[];
  lastActivity: number;
  createdAt?: number;
  createdBy?: string;
  isPrivate?: boolean;
}

/**
 * Chat Message - individual message in a room
 */
export interface ChatMessage {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  content: string;
  timestamp: number;
  processed: boolean;
  isPrivate?: boolean;
  reactions?: Map<string, number>;
}

/**
 * Queue Item - internal message queue structure
 */
export interface QueuedMessage {
  id: string;
  data: any;
  timestamp: number;
  priority: number;
  retries: number;
}

/**
 * Lock Request - for deadlock prevention
 */
export interface LockRequest {
  resourceId: string;
  resolve: () => void;
  reject: (error: Error) => void;
  timestamp: number;
}

/**
 * Queue Statistics
 */
export interface QueueStats {
  queued: number;
  processing: number;
  maxConcurrent: number;
  totalProcessed: number;
  totalFailed: number;
  averageProcessTime: number;
  oldestMessageAge: number;
}

/**
 * Worker Pool Statistics
 */
export interface WorkerPoolStats {
  totalWorkers: number;
  busyWorkers: number;
  queuedTasks: number;
  pendingTasks: number;
  totalProcessed?: number;
  averageProcessTime?: number;
}

/**
 * Resource Manager Statistics
 */
export interface ResourceManagerStats {
  totalResources: number;
  lockedResources: number;
  waitingRequests: number;
  averageWaitTime: number;
}

/**
 * Room Scheduler Statistics
 */
export interface RoomSchedulerStats {
  totalRooms: number;
  activeRooms: number;
  totalUsers: number;
  totalMessages: number;
}

/**
 * Server Statistics - aggregated metrics
 */
export interface ServerStats {
  server: {
    uptime: number;
    memory: NodeJS.MemoryUsage;
    timestamp: number;
  };
  rooms: RoomSchedulerStats;
  messageQueue: QueueStats;
  workerPool: WorkerPoolStats;
  locks: ResourceManagerStats;
}

/**
 * WebSocket Message Types
 */
export enum WebSocketMessageType {
  JOIN = 'join',
  LEAVE = 'leave',
  MESSAGE = 'message',
  TYPING = 'typing',
  USER_JOINED = 'user-joined',
  USER_LEFT = 'user-left',
  ERROR = 'error',
  PING = 'ping',
  PONG = 'pong',
}

/**
 * WebSocket Message Structure
 */
export interface WebSocketMessage {
  type: WebSocketMessageType | string;
  roomId?: string;
  userId?: string;
  userName?: string;
  content?: string;
  data?: any;
  timestamp?: number;
  error?: string;
}

/**
 * User Presence
 */
export interface UserPresence {
  userId: string;
  userName: string;
  roomId: string;
  status: 'online' | 'away' | 'offline';
  lastSeen: number;
  joinedAt: number;
}

/**
 * Room Member
 */
export interface RoomMember {
  userId: string;
  userName: string;
  role: 'admin' | 'moderator' | 'member';
  joinedAt: number;
  messageCount: number;
  status: 'online' | 'away' | 'offline';
}

/**
 * API Response Wrapper
 */
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: number;
  requestId: string;
}

/**
 * Error with context
 */
export interface AppError extends Error {
  code: string;
  statusCode: number;
  context?: any;
}

/**
 * Configuration
 */
export interface Config {
  port: number;
  wsPort: number;
  nodeEnv: 'development' | 'production' | 'test';
  workerPoolSize: number;
  messageQueueSize: number;
  maxConcurrentMessages: number;
  lockTimeout: number;
  messageBatchSize: number;
  statsInterval: number;
  corsOrigin: string | string[];
}

/**
 * Deadlock Detection Event
 */
export interface DeadlockEvent {
  resourceId: string;
  waitTime: number;
  threshold: number;
  timestamp: number;
}

/**
 * Message Processing Result
 */
export interface MessageProcessingResult {
  messageId: string;
  success: boolean;
  processingTime: number;
  workerId?: number;
  error?: string;
}

/**
 * Room Scheduling Event
 */
export interface RoomSchedulingEvent {
  roomId: string;
  messages: ChatMessage[];
  processedCount: number;
  timestamp: number;
}

/**
 * Typing Indicator
 */
export interface TypingIndicator {
  userId: string;
  roomId: string;
  isTyping: boolean;
  timestamp: number;
}

/**
 * Retry Policy
 */
export interface RetryPolicy {
  maxRetries: number;
  initialDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
}

/**
 * Rate Limit Config
 */
export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  skipSuccessfulRequests: boolean;
  skipFailedRequests: boolean;
}
