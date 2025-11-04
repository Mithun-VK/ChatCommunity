/* eslint-disable @typescript-eslint/no-explicit-any */
// src/server.ts
import express, { Express } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import cors from 'cors';
import { MessageQueue } from './lib/messageQueue.js';
import { RoomScheduler } from './services/roomScheduler.js';
import { messageWorkerPool } from './workers/messageWorker.js';
import { resourceManager } from './lib/deadlockPrevention.js';

/**
 * Type-safe WebSocket with metadata
 */
interface ChatWebSocket extends WebSocket {
  userId?: string;
  roomId?: string;
  isAlive?: boolean;
}

/**
 * Chat Server - Multithreaded with OS concepts
 */
class ChatServer {
  private app: Express;
  private server: http.Server;
  private wss: WebSocketServer;
  private messageQueue: MessageQueue;
  private roomScheduler: RoomScheduler;
  private roomConnections: Map<string, Set<ChatWebSocket>> = new Map();
  private processedMessages: Set<string> = new Set(); // ✅ Track processed messages

  constructor(port: number = 3000) {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocketServer({ server: this.server });
    this.messageQueue = new MessageQueue(5);
    this.roomScheduler = new RoomScheduler();

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.setupMessageProcessing();
    this.setupScheduling();
    this.setupHealthChecks();

    this.server.listen(port, () => {
      console.log(`🚀 Multithreaded chat server running on port ${port}`);
      console.log(`📊 Monitoring at http://localhost:${port}/stats`);
    });
  }

  /**
   * Setup Express middleware
   */
  private setupMiddleware(): void {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
  }

  /**
   * Setup REST API routes
   */
  private setupRoutes(): void {
    // Health check
    this.app.get('/health', (_req, res) => {
      res.json({ status: 'ok', timestamp: Date.now() });
    });

    // Statistics endpoint
    this.app.get('/stats', (_req, res) => {
      res.json({
        server: {
          uptime: process.uptime(),
          memory: process.memoryUsage(),
        },
        rooms: this.roomScheduler.getAllStats(),
        messageQueue: this.messageQueue.getStats(),
        workerPool: messageWorkerPool.getStats(),
        locks: resourceManager.getStats(),
        processedMessages: this.processedMessages.size,
      });
    });

    // Create room
    this.app.post('/rooms', (req, res) => {
      const { roomId, name } = req.body;
      const room = this.roomScheduler.createRoom(roomId, name);
      res.json(room);
    });

    // Get rooms
    this.app.get('/rooms', (_req, res) => {
      res.json(this.roomScheduler.getAllStats());
    });

    // Delete room
    this.app.delete('/rooms/:id', (req, res) => {
      const { id } = req.params;
      console.log(`🗑️  Deleting room: ${id}`);
      res.json({ success: true, roomId: id });
    });
  }

  /**
   * Setup WebSocket connections
   */
  private setupWebSocket(): void {
    this.wss.on('connection', (ws: ChatWebSocket) => {
      console.log('🔗 New WebSocket connection');

      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleIncomingMessage(ws, message);
        } catch (error) {
          console.error('Error parsing message:', error);
          ws.send(
            JSON.stringify({
              type: 'error',
              message: 'Invalid message format',
            })
          );
        }
      });

      ws.on('close', () => {
        this.handleDisconnect(ws);
      });

      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
      });
    });

    // Heartbeat to detect stale connections
    setInterval(() => {
      this.wss.clients.forEach((ws: any) => {
        if (!ws.isAlive) {
          ws.terminate();
          return;
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, 30000);
  }

  /**
   * Handle incoming message from client
   */
  private handleIncomingMessage(
    ws: ChatWebSocket,
    message: any
  ): void {
    switch (message.type) {
      case 'join':
        this.handleJoinRoom(ws, message);
        break;

      case 'message':
        this.handleChatMessage(ws, message);
        break;

      case 'leave':
        this.handleLeaveRoom(ws, message);
        break;

      default:
        console.warn('Unknown message type:', message.type);
    }
  }

  /**
   * Handle room join
   */
  private handleJoinRoom(ws: ChatWebSocket, message: any): void {
    const { userId, roomId } = message;

    ws.userId = userId;
    ws.roomId = roomId;

    this.roomScheduler.addUserToRoom(roomId, userId);

    if (!this.roomConnections.has(roomId)) {
      this.roomConnections.set(roomId, new Set());
    }
    this.roomConnections.get(roomId)!.add(ws);

    this.broadcastToRoom(roomId, {
      type: 'user-joined',
      userId,
      timestamp: Date.now(),
    }).catch((error) => {
      console.error('Error broadcasting user joined:', error);
    });

    ws.send(
      JSON.stringify({
        type: 'join-success',
        roomId,
        userId,
      })
    );
  }

  /**
   * Handle chat message - ✅ FIXED VERSION
   */
  private handleChatMessage(ws: ChatWebSocket, message: any): void {
    const { roomId, userId, content, data } = message;

    if (!ws.roomId || ws.roomId !== roomId) {
      ws.send(JSON.stringify({ type: 'error', message: 'Not in room' }));
      return;
    }

    // ✅ Use message ID from data if available, otherwise generate
    const messageId = data?.id || message.id || `msg-${Date.now()}-${Math.random()}`;

    // ✅ CHECK: Is this message already processed?
    if (this.processedMessages.has(messageId)) {
      console.warn(`⚠️ SERVER: Duplicate message prevented: ${messageId}`);
      return;
    }

    // ✅ Mark as processed
    this.processedMessages.add(messageId);

    // ✅ Clean up old message IDs after 5 seconds
    setTimeout(() => {
      this.processedMessages.delete(messageId);
    }, 5000);

    const chatMessage = {
      id: messageId,
      roomId,
      userId,
      content: content || data?.content,
      timestamp: Date.now(),
    };

    console.log(`📨 SERVER: Message accepted: ${messageId}`);
    this.messageQueue.enqueue(chatMessage);
  }

  /**
   * Handle room leave
   */
  private handleLeaveRoom(ws: ChatWebSocket, message: any): void {
    const { roomId, userId } = message;

    this.roomScheduler.removeUserFromRoom(roomId, userId);

    const connections = this.roomConnections.get(roomId);
    if (connections) {
      connections.delete(ws);
      if (connections.size === 0) {
        this.roomConnections.delete(roomId);
      }
    }

    this.broadcastToRoom(roomId, {
      type: 'user-left',
      userId,
      timestamp: Date.now(),
    }).catch((error) => {
      console.error('Error broadcasting user left:', error);
    });
  }

  /**
   * Handle client disconnect
   */
  private handleDisconnect(ws: ChatWebSocket): void {
    if (ws.roomId && ws.userId) {
      this.handleLeaveRoom(ws, {
        roomId: ws.roomId,
        userId: ws.userId,
      });
    }
    console.log('🔓 Client disconnected');
  }

  /**
   * Setup message processing with worker threads - ✅ FIXED
   */
  private setupMessageProcessing(): void {
    this.messageQueue.on(
      'process',
      async (message: any, callback: (error?: Error) => void) => {
        try {
          console.log(
            `⚙️  Processing message: ${message.id}`
          );

          const processed = await messageWorkerPool.executeTask({
            type: 'PROCESS_MESSAGE',
            payload: message,
          } as any);

          // ✅ BROADCAST ONLY TO OTHER CLIENTS (exclude sender)
          await this.broadcastToRoomExcludeSender(
            message.roomId,
            message.userId,
            {
              type: 'message',
              data: processed.data,
              timestamp: Date.now(),
            }
          );

          console.log(`✅ Message broadcast: ${message.id}`);
          callback();
        } catch (error) {
          console.error('Error processing message:', error);
          callback(error instanceof Error ? error : new Error(String(error)));
        }
      }
    );

    this.roomScheduler.on('process-batch', async (event: any) => {
      console.log(
        `📦 Processing batch for room ${event.roomId}: ${event.messages.length} messages`
      );
    });
  }

  /**
   * Setup room scheduling (CPU scheduling simulation)
   */
  private setupScheduling(): void {
    setInterval(() => {
      this.roomScheduler.scheduleRooms().catch((error) => {
        console.error('Scheduling error:', error);
      });
    }, 100);
  }

  /**
   * Setup health checks
   */
  private setupHealthChecks(): void {
    setInterval(() => {
      const stats = this.messageQueue.getStats();
      const roomStats = this.roomScheduler.getAllStats();

      if (stats.queued > 100) {
        console.warn('⚠️  High queue depth:', stats.queued);
      }

      if (roomStats.totalMessages > 1000) {
        console.warn('⚠️  High message backlog:', roomStats.totalMessages);
      }
    }, 5000);
  }

  /**
   * ✅ NEW: Broadcast message to room EXCLUDING sender
   */
  private async broadcastToRoomExcludeSender(
    roomId: string,
    excludeUserId: string,
    message: any
  ): Promise<void> {
    return resourceManager.withLocks([`room-${roomId}`], async () => {
      const connections = this.roomConnections.get(roomId);

      if (!connections || connections.size === 0) {
        return;
      }

      const messageData = JSON.stringify(message);

      for (const ws of connections) {
        // ✅ ONLY send to other clients (not the sender)
        if (
          ws.readyState === WebSocket.OPEN &&
          ws.userId !== excludeUserId
        ) {
          ws.send(messageData);
        }
      }
    });
  }

  /**
   * Broadcast message to room with thread safety
   */
  private async broadcastToRoom(
    roomId: string,
    message: any
  ): Promise<void> {
    return resourceManager.withLocks([`room-${roomId}`], async () => {
      const connections = this.roomConnections.get(roomId);

      if (!connections || connections.size === 0) {
        return;
      }

      const messageData = JSON.stringify(message);

      for (const ws of connections) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(messageData);
        }
      }
    });
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    console.log('🛑 Shutting down server...');

    this.wss.close();

    await messageWorkerPool.shutdown();

    resourceManager.destroy();

    this.server.close(() => {
      console.log('✅ Server shutdown complete');
      process.exit(0);
    });
  }
}

// Initialize server
const chatServer = new ChatServer(3000);

// Handle graceful shutdown
process.on('SIGTERM', () => {
  chatServer.shutdown().catch(console.error);
});
process.on('SIGINT', () => {
  chatServer.shutdown().catch(console.error);
});

export { ChatServer };
