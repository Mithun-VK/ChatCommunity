/* eslint-disable @typescript-eslint/no-explicit-any */
// src/hooks/useWebSocket.ts
import { useEffect, useRef, useCallback, useState } from 'react';

interface WebSocketMessage {
  type: string;
  userId?: string;
  roomId?: string;
  content?: string;
  data?: any;
  timestamp?: number;
  error?: string;
}

interface UseWebSocketOptions {
  url: string;
  onMessage?: (message: WebSocketMessage) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: Error) => void;
}

export const useWebSocket = ({
  url,
  onMessage,
  onConnect,
  onDisconnect,
  onError,
}: UseWebSocketOptions) => {
  const ws = useRef<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;
  const reconnectDelay = useRef(1000);

  const connect = useCallback(() => {
    try {
      ws.current = new WebSocket(url);

      ws.current.onopen = () => {
        console.log('✅ WebSocket connected');
        setIsConnected(true);
        reconnectAttempts.current = 0;
        reconnectDelay.current = 1000;
        onConnect?.();
      };

      ws.current.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          onMessage?.(message);
        } catch (error) {
          console.error('Error parsing message:', error);
          onError?.(new Error('Failed to parse message'));
        }
      };

      ws.current.onerror = (event) => {
        console.error('WebSocket error:', event);
        onError?.(new Error('WebSocket error'));
      };

      ws.current.onclose = () => {
        console.log('🔓 WebSocket disconnected');
        setIsConnected(false);
        onDisconnect?.();

        // Attempt to reconnect
        if (reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current++;
          console.log(
            `🔄 Attempting to reconnect (${reconnectAttempts.current}/${maxReconnectAttempts})...`
          );

          setTimeout(() => {
            connect();
          }, reconnectDelay.current);

          reconnectDelay.current = Math.min(
            reconnectDelay.current * 2,
            10000
          ); // Max 10s
        } else {
          console.error('❌ Max reconnection attempts reached');
          onError?.(new Error('Max reconnection attempts exceeded'));
        }
      };
    } catch (error) {
      console.error('Failed to connect:', error);
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  }, [url, onMessage, onConnect, onDisconnect, onError]);

  useEffect(() => {
    connect();

    return () => {
      if (ws.current) {
        ws.current.close();
      }
    };
  }, [connect]);

  const send = useCallback((message: WebSocketMessage) => {
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(message));
    } else {
      console.warn('WebSocket not connected');
    }
  }, []);

  const joinRoom = useCallback(
    (roomId: string, userId: string) => {
      send({
        type: 'join',
        roomId,
        userId,
      });
    },
    [send]
  );

  const sendMessage = useCallback(
    (roomId: string, userId: string, content: string) => {
      send({
        type: 'message',
        roomId,
        userId,
        content,
      });
    },
    [send]
  );

  const leaveRoom = useCallback(
    (roomId: string, userId: string) => {
      send({
        type: 'leave',
        roomId,
        userId,
      });
    },
    [send]
  );

  return {
    isConnected,
    send,
    joinRoom,
    sendMessage,
    leaveRoom,
  };
};
