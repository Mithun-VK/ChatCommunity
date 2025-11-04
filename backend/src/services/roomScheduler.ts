/* eslint-disable @typescript-eslint/no-explicit-any */
// src/services/roomScheduler.ts
import { EventEmitter } from 'events';

/**
 * Chat room with scheduling information
 */
interface ChatRoom {
  id: string;
  name: string;
  activeUsers: number;
  priority: number;
  messages: any[];
  lastActivity: number;
}

/**
 * Room Scheduler - Implements CPU scheduling (Round Robin)
 * for managing multiple chat rooms fairly
 */
export class RoomScheduler extends EventEmitter {
  private rooms: Map<string, ChatRoom> = new Map();
  private userQueues: Map<string, any[]> = new Map();
  private timeslice: number = 100; // ms per timeslice
  private schedulingQueue: string[] = []; // Ready queue

  constructor() {
    super();
  }

  /**
   * Register a new chat room
   */
  createRoom(roomId: string, name: string): ChatRoom {
    const room: ChatRoom = {
      id: roomId,
      name,
      activeUsers: 0,
      priority: 0,
      messages: [],
      lastActivity: Date.now(),
    };

    this.rooms.set(roomId, room);
    this.schedulingQueue.push(roomId);

    console.log(`✅ Room created: ${name} (${roomId})`);
    return room;
  }

  /**
   * Add user to room
   */
  addUserToRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.activeUsers++;
      room.priority = Math.max(0, room.priority + 1);
      room.lastActivity = Date.now();

      if (!this.userQueues.has(roomId)) {
        this.userQueues.set(roomId, []);
      }

      this.userQueues.get(roomId)!.push(userId);
      console.log(`👤 User ${userId} joined room ${roomId}`);
    }
  }

  /**
   * Remove user from room
   */
  removeUserFromRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.activeUsers = Math.max(0, room.activeUsers - 1);
      room.priority = Math.max(0, room.priority - 1);

      const queue = this.userQueues.get(roomId);
      if (queue) {
        const index = queue.indexOf(userId);
        if (index > -1) {
          queue.splice(index, 1);
        }
      }

      console.log(`👋 User ${userId} left room ${roomId}`);
    }
  }

  /**
   * Add message to room queue
   */
  enqueueMessage(roomId: string, message: any): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.messages.push(message);
      room.lastActivity = Date.now();
    }
  }

  /**
   * Get next batch of messages from a room (Round Robin)
   */
  getNextBatch(roomId: string, batchSize: number = 10): any[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];

    return room.messages.splice(0, batchSize);
  }

  /**
   * Schedule rooms - implements round-robin scheduling
   */
  async scheduleRooms(): Promise<void> {
    if (this.schedulingQueue.length === 0) return;

    // Get active rooms sorted by priority (higher priority = more users)
    const activeRooms = Array.from(this.rooms.values())
      .filter((room) => room.activeUsers > 0 || room.messages.length > 0)
      .sort((a, b) => b.priority - a.priority);

    for (const room of activeRooms) {
      await this.processRoomMessages(room);
      await this.sleep(this.timeslice);
    }

    // Rotate scheduling queue for fairness
    const first = this.schedulingQueue.shift();
    if (first) {
      this.schedulingQueue.push(first);
    }
  }

  /**
   * Process messages in a room
   */
  private async processRoomMessages(room: ChatRoom): Promise<void> {
    const batch = this.getNextBatch(room.id, 10);

    if (batch.length > 0) {
      this.emit('process-batch', {
        roomId: room.id,
        messages: batch,
      });
    }
  }

  /**
   * Helper sleep function
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get room statistics
   */
  getRoomStats(roomId: string): ChatRoom | undefined {
    return this.rooms.get(roomId);
  }

  /**
   * Get all rooms statistics
   */
  getAllStats(): {
    totalRooms: number;
    activeRooms: number;
    totalUsers: number;
    totalMessages: number;
  } {
    let totalUsers = 0;
    let totalMessages = 0;
    let activeRooms = 0;

    for (const room of this.rooms.values()) {
      if (room.activeUsers > 0) activeRooms++;
      totalUsers += room.activeUsers;
      totalMessages += room.messages.length;
    }

    return {
      totalRooms: this.rooms.size,
      activeRooms,
      totalUsers,
      totalMessages,
    };
  }
}
