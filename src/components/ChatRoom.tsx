/* eslint-disable @typescript-eslint/no-explicit-any */
// src/components/ChatRoom.tsx
import { useState, useEffect, useRef, useCallback } from "react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Send, Hash, AlertCircle, Loader2, Wifi, WifiOff } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { formatDistanceToNow } from "date-fns"
import { supabase } from "@/integrations/supabase/client"

interface Message {
  id: string
  content: string
  userId: string
  roomId: string
  timestamp: number
  userName: string
  processed?: boolean
}

interface WebSocketMessage {
  type: string
  userId?: string
  roomId?: string
  content?: string
  data?: any
  timestamp?: number
  error?: string
}

interface ChatRoomProps {
  roomId: string
  roomName: string
  userId: string
  userName: string
}

// Global WebSocket connection - shared across all ChatRoom instances
let globalWs: WebSocket | null = null
let wsConnectionPromise: Promise<WebSocket> | null = null

/**
 * Get or create global WebSocket connection
 */
function getOrCreateWebSocket(wsUrl: string): Promise<WebSocket> {
  // Return existing connection if open
  if (globalWs && globalWs.readyState === WebSocket.OPEN) {
    return Promise.resolve(globalWs)
  }

  // Return pending promise if connecting
  if (wsConnectionPromise) {
    return wsConnectionPromise
  }

  // Create new connection
  wsConnectionPromise = new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)

    ws.onopen = () => {
      console.log("✅ WebSocket connected (global)")
      globalWs = ws
      wsConnectionPromise = null
      resolve(ws)
    }

    ws.onerror = () => {
      console.error("❌ WebSocket error (global)")
      wsConnectionPromise = null
      reject(new Error("WebSocket connection failed"))
    }

    ws.onclose = () => {
      console.log("🔓 WebSocket closed (global)")
      globalWs = null
      wsConnectionPromise = null
    }
  })

  return wsConnectionPromise
}

const ChatRoom = ({ roomId, roomName, userId, userName }: ChatRoomProps) => {
  // State
  const [messages, setMessages] = useState<Message[]>([])
  const [newMessage, setNewMessage] = useState("")
  const [isConnected, setIsConnected] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSending, setIsSending] = useState(false)
  const [activeUsers, setActiveUsers] = useState(0)
  const [messageIds, setMessageIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  // Refs
  const scrollRef = useRef<HTMLDivElement>(null)
  const messageHandlerRef = useRef<((data: string) => void) | null>(null)

  const WS_SERVER_URL = import.meta.env.VITE_WS_SERVER_URL || "ws://localhost:3000"
  const { toast } = useToast()

  /**
   * Load room members from Supabase - Manual query approach
   */
  const loadRoomMembers = useCallback(async () => {
    try {
      console.log(`📋 Loading room members for: ${roomId}`)

      // ✅ STEP 1: Get all member IDs in the room
      const { data: memberIds, error: memberError } = await supabase
        .from("room_members")
        .select("user_id")
        .eq("room_id", roomId)

      if (memberError) {
        console.error("❌ Error loading room members:", memberError)
        setError(memberError.message)
        return
      }

      if (!memberIds || memberIds.length === 0) {
        console.warn("⚠️ No members in this room")
        setActiveUsers(0)
        setError(null)
        return
      }

      // ✅ STEP 2: Get all user IDs
      const userIds = memberIds.map((m: any) => m.user_id)
      console.log(`📍 Found ${userIds.length} member IDs`)

      // ✅ STEP 3: Query profiles for those user IDs
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, username, display_name, status")
        .in("id", userIds)

      if (profileError) {
        console.error("❌ Error loading profiles:", profileError)
        setError(profileError.message)
        return
      }

      if (!profiles) {
        console.warn("⚠️ No profiles found")
        setActiveUsers(0)
        return
      }

      console.log(`✅ Successfully loaded ${profiles.length} room members`)
      setActiveUsers(profiles.length)
      setError(null)
    } catch (err) {
      console.error("Error loading room members:", err)
      setError(err instanceof Error ? err.message : "Unknown error")
    }
  }, [roomId])

  /**
   * Create message handler function - WITH ENHANCED DEDUPLICATION
   */
  const createMessageHandler = useCallback(
    (ws: WebSocket) => {
      return (data: string) => {
        try {
          const message: WebSocketMessage = JSON.parse(data)

          switch (message.type) {
            case "message": {
              const messageData = message.data || message
              const msgId = messageData.id || `msg-${Date.now()}`

              // ✅ CHECK 1: Quick set lookup for already tracked IDs
              if (messageIds.has(msgId)) {
                console.warn(`⚠️ Duplicate message skipped (tracked): ${msgId}`)
                return
              }

              // ✅ CHECK 2: Verify message doesn't already exist in chat
              setMessages((prevMessages) => {
                const isDuplicate = prevMessages.some((m) => m.id === msgId)
                if (isDuplicate) {
                  console.warn(
                    `⚠️ Duplicate message prevented (already in chat): ${msgId}`
                  )
                  return prevMessages
                }

                // ✅ Message is unique - add it
                const newMsg: Message = {
                  id: msgId,
                  content: messageData.content || "",
                  userId: messageData.userId || "unknown",
                  roomId: messageData.roomId || roomId,
                  timestamp: messageData.timestamp || Date.now(),
                  userName: messageData.userName || "Anonymous",
                  processed: true,
                }

                console.log(`📨 New message added: ${msgId}`)

                // Track this message ID
                setMessageIds((prev) => new Set(prev).add(msgId))

                return [...prevMessages, newMsg]
              })

              break
            }

            case "join-success":
              console.log("✅ Successfully joined room")
              setIsLoading(false)
              setError(null)
              break

            case "user-joined":
              console.log(`👤 User joined: ${message.userId}`)
              setActiveUsers((prev) => prev + 1)
              break

            case "user-left":
              console.log(`👋 User left: ${message.userId}`)
              setActiveUsers((prev) => Math.max(0, prev - 1))
              break

            case "error": {
              console.error("Server error:", message.data)
              const errorMsg = message.error || "Unknown error"
              setError(errorMsg)
              toast({
                title: "Server Error",
                description: errorMsg,
                variant: "destructive",
              })
              break
            }

            default:
              console.log(`Received unknown message type: ${message.type}`)
              break
          }
        } catch (err) {
          console.error("Error parsing WebSocket message:", err)
        }
      }
    },
    [roomId, messageIds, toast]
  )

  /**
   * Join room
   */
  const joinRoom = useCallback(
    (ws: WebSocket) => {
      const message: WebSocketMessage = {
        type: "join",
        roomId,
        userId,
      }

      ws.send(JSON.stringify(message))
      console.log(`👋 Sent join message for room: ${roomId}`)
    },
    [roomId, userId]
  )

  /**
   * Send message
   */
  const sendMessage = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()

      if (!newMessage.trim()) return

      if (!isConnected) {
        toast({
          title: "Not Connected",
          description: "WebSocket not connected. Please wait...",
          variant: "destructive",
        })
        return
      }

      setIsSending(true)

      try {
        const messageId = `msg-${Date.now()}-${Math.random().toString(36).substring(7)}`

        // ✅ Pre-track the message ID to prevent duplicates
        setMessageIds((prev) => new Set(prev).add(messageId))

        const msgObj: WebSocketMessage = {
          type: "message",
          roomId,
          userId,
          content: newMessage,
          data: {
            id: messageId,
            content: newMessage,
            userId,
            userName,
            roomId,
            timestamp: Date.now(),
          },
        }

        if (globalWs && globalWs.readyState === WebSocket.OPEN) {
          globalWs.send(JSON.stringify(msgObj))

          // ✅ Optimistic update - mark as processing
          const optimisticMessage: Message = {
            id: messageId,
            content: newMessage,
            userId,
            roomId,
            timestamp: Date.now(),
            userName,
            processed: false,
          }

          setMessages((prev) => {
            // ✅ Ensure we don't add duplicate on optimistic update
            if (prev.some((m) => m.id === messageId)) {
              console.warn(`⚠️ Optimistic update prevented duplicate: ${messageId}`)
              return prev
            }
            return [...prev, optimisticMessage]
          })

          setNewMessage("")
          console.log(`✅ Message sent: ${messageId}`)
        } else {
          throw new Error("WebSocket not open")
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Unknown error"
        console.error("Error sending message:", err)
        setError(errorMsg)
        toast({
          title: "Error Sending Message",
          description: errorMsg,
          variant: "destructive",
        })
      } finally {
        setIsSending(false)
      }
    },
    [newMessage, isConnected, roomId, userId, userName, toast]
  )

  // Initialize WebSocket connection ONCE
  useEffect(() => {
    let isMounted = true
    let retryTimeout: NodeJS.Timeout | null = null

    const initWebSocket = async () => {
      try {
        console.log(`🔌 Initializing WebSocket for room: ${roomId}`)
        const ws = await getOrCreateWebSocket(WS_SERVER_URL)

        if (!isMounted) return

        // Create and attach message handler
        const handler = createMessageHandler(ws)
        messageHandlerRef.current = handler
        ws.onmessage = (event) => handler(event.data)

        setIsConnected(true)
        setError(null)

        // Join room
        joinRoom(ws)

        // Load room members
        loadRoomMembers()

        toast({
          title: "Connected",
          description: `Connected to ${roomName}`,
        })
      } catch (err) {
        if (!isMounted) return

        const errorMsg = err instanceof Error ? err.message : "Connection failed"
        console.error("Failed to initialize WebSocket:", err)
        setIsConnected(false)
        setError(errorMsg)

        toast({
          title: "Connection Failed",
          description: errorMsg,
          variant: "destructive",
        })

        // Retry after delay
        retryTimeout = setTimeout(initWebSocket, 3000)
      }
    }

    initWebSocket()

    return () => {
      isMounted = false
      if (retryTimeout) clearTimeout(retryTimeout)
    }
  }, [roomId, WS_SERVER_URL, roomName, createMessageHandler, joinRoom, loadRoomMembers, toast])

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages])

  return (
    <Card className="flex flex-col h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden shadow-lg">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between bg-gradient-to-r from-primary/5 to-accent/5">
        <div className="flex items-center gap-3 flex-1">
          <Hash className="h-5 w-5 text-primary" />
          <div>
            <h2 className="text-xl font-bold text-foreground">{roomName}</h2>
            <p className="text-xs text-muted-foreground">
              {activeUsers} active • {messages.length} messages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/50">
            {isConnected ? (
              <>
                <Wifi className="h-4 w-4 text-green-600 animate-pulse" />
                <span className="text-xs text-green-600 font-medium">Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4 text-red-600 animate-pulse" />
                <span className="text-xs text-red-600 font-medium">Connecting...</span>
              </>
            )}
          </div>

          <Badge variant="secondary" className="text-xs rounded-full">
            {isLoading ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              messages.length
            )}
          </Badge>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mx-3 mt-3 p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-sm text-red-600 dark:text-red-200">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Messages Area */}
      <ScrollArea className="flex-1 p-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Loading messages...</p>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-center">
            <div>
              <Hash className="h-12 w-12 opacity-30 mx-auto mb-2" />
              <p className="text-sm">No messages yet. Start the conversation!</p>
              <p className="text-xs text-muted-foreground mt-1">
                Be the first to send a message in {roomName}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={`${message.id}-${message.timestamp}`}
                className={`flex gap-3 animate-fade-in ${
                  message.userId === userId ? "flex-row-reverse" : ""
                } ${!message.processed ? "opacity-60" : ""}`}
              >
                <Avatar className="h-10 w-10 ring-2 ring-background flex-shrink-0">
                  <AvatarFallback className="bg-gradient-to-br from-primary to-accent text-primary-foreground text-sm font-semibold">
                    {message.userName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>

                <div
                  className={`flex flex-col ${
                    message.userId === userId ? "items-end" : "items-start"
                  } max-w-[70%] gap-1`}
                >
                  <div className="flex items-center gap-2 px-1">
                    <span className="text-sm font-semibold text-foreground">
                      {message.userName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(message.timestamp), {
                        addSuffix: true,
                      })}
                    </span>
                    {!message.processed && (
                      <span className="text-xs text-yellow-600 dark:text-yellow-400">
                        sending...
                      </span>
                    )}
                  </div>
                  <div
                    className={`rounded-2xl px-4 py-3 shadow-sm break-words ${
                      message.userId === userId
                        ? "bg-gradient-to-br from-primary to-accent text-primary-foreground"
                        : "bg-secondary/80 text-secondary-foreground"
                    }`}
                  >
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">
                      {message.content}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            <div ref={scrollRef} />
          </div>
        )}
      </ScrollArea>

      {/* Input Area */}
      <form
        onSubmit={sendMessage}
        className="p-4 border-t border-border bg-gradient-to-r from-muted/30 to-muted/10"
      >
        {!isConnected && (
          <div className="mb-3 flex items-center gap-2 p-3 bg-yellow-50 dark:bg-yellow-950 text-yellow-800 dark:text-yellow-200 rounded-lg text-xs border border-yellow-200 dark:border-yellow-800">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>Connecting to server... Please wait</span>
          </div>
        )}

        <div className="flex gap-3">
          <Input
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={
              isConnected ? "Type a message..." : "Waiting for connection..."
            }
            disabled={!isConnected || isSending}
            className="flex-1 rounded-xl border-2 focus:border-primary transition-all duration-200 bg-background/50 disabled:opacity-50"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!newMessage.trim() || !isConnected || isSending}
            className="rounded-xl w-12 h-12 bg-gradient-to-br from-primary to-accent hover:opacity-90 transition-all duration-200 disabled:opacity-50"
          >
            {isSending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default ChatRoom
