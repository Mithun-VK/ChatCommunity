/* eslint-disable react-refresh/only-export-components */
// src/context/ChatContext.tsx
import { createContext, useContext, useState, useCallback } from 'react';

interface ChatMessage {
  id: string;
  userId: string;
  content: string;
  timestamp: number;
  userName?: string;
}

interface ChatRoom {
  id: string;
  name: string;
  messages: ChatMessage[];
  activeUsers: number;
  participants: string[];
}

interface ChatContextType {
  rooms: Map<string, ChatRoom>;
  currentRoom: ChatRoom | null;
  currentUserId: string | null;
  isLoading: boolean;
  error: string | null;

  createRoom: (roomId: string, name: string) => void;
  joinRoom: (roomId: string, name: string) => Promise<void>;
  leaveRoom: (roomId: string) => void;
  addMessage: (roomId: string, message: ChatMessage) => void;
  updateRoomUsers: (roomId: string, activeUsers: number) => void;
  setCurrentUser: (userId: string) => void;
  setError: (error: string | null) => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

export const ChatProvider = ({ children }: { children: React.ReactNode }) => {
  const [rooms, setRooms] = useState<Map<string, ChatRoom>>(new Map());
  const [currentRoom, setCurrentRoom] = useState<ChatRoom | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createRoom = useCallback((roomId: string, name: string) => {
    const newRoom: ChatRoom = {
      id: roomId,
      name,
      messages: [],
      activeUsers: 0,
      participants: [],
    };

    setRooms((prev) => new Map(prev).set(roomId, newRoom));
  }, []);

  const joinRoom = useCallback(
    async (roomId: string, name: string) => {
      setIsLoading(true);
      try {
        const room = rooms.get(roomId) || {
          id: roomId,
          name,
          messages: [],
          activeUsers: 0,
          participants: [],
        };

        setRooms((prev) => new Map(prev).set(roomId, room));
        setCurrentRoom(room);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to join room');
      } finally {
        setIsLoading(false);
      }
    },
    [rooms]
  );

  const leaveRoom = useCallback((roomId: string) => {
    setCurrentRoom(null);
  }, []);

  const addMessage = useCallback((roomId: string, message: ChatMessage) => {
    setRooms((prev) => {
      const newRooms = new Map(prev);
      const room = newRooms.get(roomId);

      if (room) {
        room.messages.push(message);
        newRooms.set(roomId, room);

        // Update current room if it's the same
        if (currentRoom?.id === roomId) {
          setCurrentRoom({ ...room });
        }
      }

      return newRooms;
    });
  }, [currentRoom]);

  const updateRoomUsers = useCallback(
    (roomId: string, activeUsers: number) => {
      setRooms((prev) => {
        const newRooms = new Map(prev);
        const room = newRooms.get(roomId);

        if (room) {
          room.activeUsers = activeUsers;
          newRooms.set(roomId, room);

          if (currentRoom?.id === roomId) {
            setCurrentRoom({ ...room });
          }
        }

        return newRooms;
      });
    },
    [currentRoom]
  );

  const value: ChatContextType = {
    rooms,
    currentRoom,
    currentUserId,
    isLoading,
    error,
    createRoom,
    joinRoom,
    leaveRoom,
    addMessage,
    updateRoomUsers,
    setCurrentUser: setCurrentUserId,
    setError,
  };

  return (
    <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within ChatProvider');
  }
  return context;
};
