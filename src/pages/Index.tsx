/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-explicit-any */
// src/pages/Index.tsx
import { useState, useEffect, useCallback, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { supabase } from "@/integrations/supabase/client"
import { Button } from "@/components/ui/button"
import { LogOut, MessageSquare, Wifi, WifiOff, Activity, Zap, Users, MessageCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import RoomList from "@/components/RoomList"
import ChatRoom from "@/components/ChatRoom"
import UserList from "@/components/UserList"
import { useToast } from "@/hooks/use-toast"

/**
 * WebSocket message interface
 */
interface WebSocketMessage {
  type: string
  userId?: string
  roomId?: string
  data?: any
  timestamp?: number
}

/**
 * Server stats interface
 */
interface ServerStats {
  server?: {
    uptime: number
    memory: NodeJS.MemoryUsage
    timestamp: number
  }
  rooms?: {
    totalRooms: number
    activeRooms: number
    totalUsers: number
    totalMessages: number
  }
  messageQueue?: {
    queued: number
    processing: number
    maxConcurrent: number
    totalProcessed: number
    totalFailed: number
    averageProcessTime: number
    oldestMessageAge: number
  }
  workerPool?: {
    totalWorkers: number
    busyWorkers: number
    queuedTasks: number
    pendingTasks: number
  }
  locks?: {
    totalResources: number
    lockedResources: number
    waitingRequests: number
    averageWaitTime: number
  }
}

const Index = () => {
  const navigate = useNavigate()
  const { toast } = useToast()

  // Auth & Profile State
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  // Room & Chat State
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [selectedRoomName, setSelectedRoomName] = useState<string>("")

  // Connection State
  const [isWebSocketConnected, setIsWebSocketConnected] = useState(false)
  const [serverStats, setServerStats] = useState<ServerStats | null>(null)
  const [reconnectAttempts, setReconnectAttempts] = useState(0)
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected">(
    "disconnected"
  )

  // Refs
  const wsRef = useRef<WebSocket | null>(null)
  const statsIntervalRef = useRef<NodeJS.Timeout>()
  const heartbeatIntervalRef = useRef<NodeJS.Timeout>()
  const reconnectTimeoutRef = useRef<NodeJS.Timeout>()

  const WS_SERVER_URL = import.meta.env.VITE_WS_SERVER_URL || "ws://localhost:3000"
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000"
  const MAX_RECONNECT_ATTEMPTS = 5

  /**
   * Connect to WebSocket server
   */
  const connectWebSocket = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return
    }

    setConnectionStatus("connecting")

    try {
      console.log(`🔌 Connecting to WebSocket at ${WS_SERVER_URL}`)
      const ws = new WebSocket(WS_SERVER_URL)

      ws.onopen = () => {
        console.log("✅ WebSocket connected")
        setIsWebSocketConnected(true)
        setConnectionStatus("connected")
        setReconnectAttempts(0)

        toast({
          title: "Connected",
          description: "Connected to chat server",
        })

        setupHeartbeat(ws)
      }

      ws.onmessage = (event) => {
        handleWebSocketMessage(event.data)
      }

      ws.onerror = (error) => {
        console.error("❌ WebSocket error:", error)
        setIsWebSocketConnected(false)
        setConnectionStatus("disconnected")
      }

      ws.onclose = () => {
        console.log("🔓 WebSocket disconnected")
        setIsWebSocketConnected(false)
        setConnectionStatus("disconnected")
        wsRef.current = null

        if (heartbeatIntervalRef.current) {
          clearInterval(heartbeatIntervalRef.current)
        }

        // Attempt to reconnect
        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS && user) {
          const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 10000)
          console.log(`🔄 Reconnecting in ${delay}ms...`)

          reconnectTimeoutRef.current = setTimeout(() => {
            setReconnectAttempts((prev) => prev + 1)
            connectWebSocket()
          }, delay)
        }
      }

      wsRef.current = ws
    } catch (error) {
      console.error("Failed to connect:", error)
      setIsWebSocketConnected(false)
      setConnectionStatus("disconnected")
    }
  }, [WS_SERVER_URL, reconnectAttempts, user, toast])

  /**
   * Setup heartbeat to keep connection alive
   */
  const setupHeartbeat = useCallback((ws: WebSocket) => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current)
    }

    heartbeatIntervalRef.current = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ping", timestamp: Date.now() }))
      }
    }, 30000)
  }, [])

  /**
   * Handle incoming WebSocket messages
   */
  const handleWebSocketMessage = useCallback((data: string) => {
    try {
      const message: WebSocketMessage = JSON.parse(data)

      switch (message.type) {
        case "pong":
          // Heartbeat response - connection is alive
          break

        case "error":
          console.error("Server error:", message.data)
          toast({
            title: "Server Error",
            description: message.data?.error || "Unknown error",
            variant: "destructive",
          })
          break

        case "message":
          // Handle incoming message
          console.log("📨 New message received:", message.data)
          break

        case "user-joined":
        case "user-left":
        case "typing":
          // These are handled by ChatRoom component
          break

        default:
          console.debug("Unknown message type:", message.type)
      }
    } catch (error) {
      console.error("Error parsing WebSocket message:", error)
    }
  }, [toast])

  /**
   * Fetch server statistics
   */
  const fetchServerStats = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/stats`)
      if (!response.ok) throw new Error("Failed to fetch stats")

      const data = await response.json()
      setServerStats(data)
    } catch (error) {
      console.error("Error fetching stats:", error)
    }
  }, [API_BASE_URL])

  /**
   * Check authentication and initialize
   */
  const checkUser = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        navigate("/auth")
        return
      }

      setUser(session.user)
      await loadProfile(session.user.id)
    } catch (error) {
      console.error("Auth check error:", error)
      navigate("/auth")
    } finally {
      setLoading(false)
    }
  }, [navigate])

  /**
   * Load user profile from Supabase
   */
  const loadProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single()

      if (error && error.code !== "PGRST116") {
        throw error
      }

      if (data) {
        setProfile(data)
      } else {
        // Create profile if doesn't exist
        const { data: newProfile, error: createError } = await supabase
          .from("profiles")
          .insert({
            id: userId,
            username: userId.substring(0, 8),
            display_name: "Anonymous",
            status: "online",
          })
          .select()
          .single()

        if (createError) throw createError
        setProfile(newProfile)

        toast({
          title: "Welcome!",
          description: "Your profile has been created",
        })
      }
    } catch (error) {
      console.error("Profile load error:", error)
      toast({
        title: "Error loading profile",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      })
    }
  }, [toast])

  /**
   * Update user presence
   */
  const updatePresence = useCallback(
    async (status: "online" | "offline" | "away") => {
      if (!user) return

      try {
        await supabase
          .from("profiles")
          .update({
            status,
            last_seen: new Date().toISOString(),
          })
          .eq("id", user.id)
      } catch (error) {
        console.error("Presence update error:", error)
      }
    },
    [user]
  )

  /**
   * Handle sign out
   */
  const handleSignOut = useCallback(async () => {
    try {
      await updatePresence("offline")

      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }

      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
      }

      const { error } = await supabase.auth.signOut()

      if (error) {
        toast({
          title: "Error signing out",
          description: error.message,
          variant: "destructive",
        })
      } else {
        toast({
          title: "Signed out",
          description: "See you next time!",
        })
        navigate("/auth")
      }
    } catch (error) {
      console.error("Sign out error:", error)
      navigate("/auth")
    }
  }, [updatePresence, navigate, toast])

  /**
   * Handle room selection
   */
  const handleRoomSelect = useCallback((roomId: string, roomName: string) => {
    setSelectedRoomId(roomId)
    setSelectedRoomName(roomName)
  }, [])

  /**
   * Handle page visibility change
   */
  const handleVisibilityChange = useCallback(() => {
    if (document.hidden) {
      updatePresence("away")
    } else {
      updatePresence("online")
    }
  }, [updatePresence])

  // Initialize on mount
  useEffect(() => {
    checkUser()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        setUser(null)
        setProfile(null)
        navigate("/auth")
      } else if (event === "SIGNED_IN" && session) {
        setUser(session.user)
      }
    })

    return () => subscription.unsubscribe()
  }, [checkUser, navigate])

  // Connect to WebSocket when user loads
  useEffect(() => {
    if (user && profile) {
      connectWebSocket()
      updatePresence("online")
    }

    return () => {
      if (wsRef.current) {
        wsRef.current.close()
      }
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current)
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
      }
    }
  }, [user, profile, connectWebSocket, updatePresence])

  // Setup stats polling
  useEffect(() => {
    if (isWebSocketConnected) {
      fetchServerStats()
      statsIntervalRef.current = setInterval(fetchServerStats, 15000)
    }

    return () => {
      if (statsIntervalRef.current) {
        clearInterval(statsIntervalRef.current)
      }
    }
  }, [isWebSocketConnected, fetchServerStats])

  // Setup visibility change handler
  useEffect(() => {
    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [handleVisibilityChange])

  // Loading screen
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center animate-fade-in space-y-4">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full" />
            <MessageSquare className="h-16 w-16 mx-auto relative text-primary animate-glow-pulse" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-foreground">Chat Server</h2>
            <p className="text-muted-foreground">Initializing...</p>
          </div>
        </div>
      </div>
    )
  }

  if (!user || !profile) return null

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      {/* Header */}
      <header className="border-b border-border bg-card/50 backdrop-blur-xl px-6 py-4 animate-fade-in shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            {/* Logo */}
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary via-accent to-primary shadow-lg flex items-center justify-center flex-shrink-0">
              <MessageSquare className="w-6 h-6 text-primary-foreground" />
            </div>

            {/* Title & User Info */}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Chat Server</h1>
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <Activity className="w-3 h-3 flex-shrink-0" />
                <span className="truncate">@{profile.username}</span>
              </p>
            </div>

            {/* Connection Status */}
            <div className="ml-auto flex items-center gap-4 flex-shrink-0">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/50">
                {connectionStatus === "connected" ? (
                  <>
                    <Wifi className="w-4 h-4 text-green-600 animate-pulse" />
                    <span className="text-xs text-green-600 font-medium">Connected</span>
                  </>
                ) : connectionStatus === "connecting" ? (
                  <>
                    <Zap className="w-4 h-4 text-yellow-600 animate-pulse" />
                    <span className="text-xs text-yellow-600 font-medium">Connecting...</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-4 h-4 text-red-600 animate-pulse" />
                    <span className="text-xs text-red-600 font-medium">
                      Offline ({reconnectAttempts}/{MAX_RECONNECT_ATTEMPTS})
                    </span>
                  </>
                )}
              </div>

              {/* Server Stats - Development Only */}
              {serverStats && process.env.NODE_ENV === "development" && (
                <div className="hidden lg:flex items-center gap-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Zap className="w-3 h-3 text-yellow-600" />
                    <span>Queue: {serverStats.messageQueue?.queued || 0}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Users className="w-3 h-3 text-blue-600" />
                    <span>Workers: {serverStats.workerPool?.busyWorkers || 0}/{serverStats.workerPool?.totalWorkers || 0}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sign Out Button */}
          <Button
            onClick={handleSignOut}
            variant="outline"
            size="sm"
            className="ml-4 hover:bg-destructive hover:text-destructive-foreground transition-all rounded-xl flex-shrink-0"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex gap-4 p-4 overflow-hidden animate-slide-up">
        {/* Sidebar - Room List */}
        <div className="w-64 flex-shrink-0 min-w-0">
          <RoomList
            userId={user.id}
            selectedRoomId={selectedRoomId}
            onRoomSelect={handleRoomSelect}
            isWebSocketConnected={isWebSocketConnected}
          />
        </div>

        {/* Main Chat Area */}
        <div className="flex-1 min-w-0 animate-fade-in">
          {selectedRoomId && selectedRoomName ? (
            <ChatRoom
              roomId={selectedRoomId}
              roomName={selectedRoomName}
              userId={user.id}
              userName={profile.username}
            />
          ) : (
            <div className="h-full flex items-center justify-center border border-border rounded-2xl bg-gradient-to-br from-card to-card/50 backdrop-blur-sm overflow-hidden">
              <div className="text-center text-muted-foreground animate-slide-up space-y-6 p-8 max-w-md">
                {/* Empty State Icon */}
                <div className="relative">
                  <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full" />
                  <MessageSquare className="h-20 w-20 mx-auto relative text-primary animate-glow-pulse" />
                </div>

                {/* Empty State Content */}
                <div className="space-y-2">
                  <h2 className="text-3xl font-bold text-foreground">Welcome to Chat Server</h2>
                  <p className="text-lg text-muted-foreground">
                    Select a room from the sidebar to start chatting
                  </p>
                </div>

                {/* Features Stats */}
                {serverStats?.rooms && (
                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-border/50">
                    <div className="space-y-1">
                      <div className="flex items-center justify-center gap-1 mb-1">
                        <MessageCircle className="w-4 h-4 text-primary" />
                      </div>
                      <div className="text-2xl font-bold text-primary">
                        {serverStats.rooms.totalRooms || 0}
                      </div>
                      <p className="text-xs text-muted-foreground">Rooms</p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-center gap-1 mb-1">
                        <Users className="w-4 h-4 text-accent" />
                      </div>
                      <div className="text-2xl font-bold text-accent">
                        {serverStats.rooms.totalUsers || 0}
                      </div>
                      <p className="text-xs text-muted-foreground">Users</p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-center gap-1 mb-1">
                        <Zap className="w-4 h-4 text-green-600" />
                      </div>
                      <div className="text-2xl font-bold text-green-600">
                        {serverStats.rooms.totalMessages || 0}
                      </div>
                      <p className="text-xs text-muted-foreground">Messages</p>
                    </div>
                  </div>
                )}

                {/* CTA */}
                <div className="flex items-center justify-center gap-2 text-sm pt-4">
                  <div className="flex -space-x-2">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent border-2 border-background"
                      />
                    ))}
                  </div>
                  <span className="text-muted-foreground">Join the conversation</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar - User List */}
        {selectedRoomId && (
          <div className="w-64 flex-shrink-0 min-w-0">
            <UserList roomId={selectedRoomId} />
          </div>
        )}
      </div>
    </div>
  )
}

export default Index
