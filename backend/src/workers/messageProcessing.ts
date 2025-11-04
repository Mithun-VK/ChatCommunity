// src/workers/messageProcessing.ts
import { parentPort } from 'worker_threads';

/**
 * Message types for worker processing
 */
enum MessageType {
  PROCESS_MESSAGE = 'PROCESS_MESSAGE',
  ENCRYPT_MESSAGE = 'ENCRYPT_MESSAGE',
  VALIDATE_MESSAGE = 'VALIDATE_MESSAGE',
}

/**
 * Worker message handler - runs in thread pool
 */
if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      let result: any;

      switch (task.type) {
        case MessageType.PROCESS_MESSAGE:
          result = await processMessage(task.payload);
          break;

        case MessageType.ENCRYPT_MESSAGE:
          result = await encryptMessage(task.payload);
          break;

        case MessageType.VALIDATE_MESSAGE:
          result = await validateMessage(task.payload);
          break;

        default:
          throw new Error(`Unknown task type: ${task.type}`);
      }

      // Send success response
      parentPort!.postMessage({
        id: task.id,
        success: true,
        data: result,
      });
    } catch (error) {
      // Send error response
      parentPort!.postMessage({
        id: task.id,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

/**
 * Process chat message
 */
async function processMessage(payload: any): Promise<any> {
  // Simulate CPU-intensive work
  return {
    processed: true,
    messageId: payload.id,
    timestamp: Date.now(),
    content: payload.content?.trim() || '',
    userId: payload.userId,
  };
}

/**
 * Encrypt message (example)
 */
async function encryptMessage(payload: any): Promise<any> {
  // Placeholder for encryption logic
  return {
    encrypted: true,
    ciphertext: Buffer.from(payload.content || '').toString('base64'),
  };
}

/**
 * Validate message
 */
async function validateMessage(payload: any): Promise<any> {
  const errors: string[] = [];

  if (!payload.content || payload.content.trim().length === 0) {
    errors.push('Message content cannot be empty');
  }

  if (payload.content && payload.content.length > 5000) {
    errors.push('Message exceeds maximum length (5000 chars)');
  }

  if (!payload.userId) {
    errors.push('User ID is required');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
