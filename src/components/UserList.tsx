/* eslint-disable @typescript-eslint/no-explicit-any */
// src/components/UserList.tsx
import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/integrations/supabase/client"
import { Card } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Users,
  Loader2,
  AlertCircle,
  MessageCircle,
  MoreVertical,
  Clock,
  Zap,
  User,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

interface User {
  id: string
  username: string
  display_name: string
  status: "online" | "away" | "offline"
  last_seen?: string
}

interface UserListProps {
  roomId: string | null
  currentUserId?: string
}

const UserList = ({ roomId, currentUserId }: UserListProps) => {
  // State
  const [users, setUsers] = useState<User[]>([])
  const [filteredUsers, setFilteredUsers] = useState<User[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState({
    total: 0,
    online: 0,
    away: 0,
    offline: 0,
  })

  const { toast } = useToast()

  /**
   * Helper function to validate and cast status
   */
  const getValidStatus = (status: any): "online" | "away" | "offline" => {
    const validStatuses = ["online", "away", "offline"]
    if (validStatuses.includes(status)) {
      return status as "online" | "away" | "offline"
    }
    return "offline"
  }

  /**
   * Load room members from Supabase - Manual query approach
   */
  const loadRoomUsers = useCallback(async () => {
    if (!roomId) return

    setIsLoading(true)
    setError(null)

    try {
      console.log(`📋 Loading users for room: ${roomId}`)

      // ✅ STEP 1: Get all member IDs in the room
      const { data: memberIds, error: memberError } = await supabase
        .from("room_members")
        .select("user_id, joined_at")
        .eq("room_id", roomId)
        .order("joined_at", { ascending: false })

      if (memberError) {
        console.error("❌ Error loading room members:", memberError)
        setError(memberError.message)
        throw memberError
      }

      if (!memberIds || memberIds.length === 0) {
        console.warn("⚠️ No members in this room")
        setUsers([])
        setFilteredUsers([])
        setStats({ total: 0, online: 0, away: 0, offline: 0 })
        return
      }

      // ✅ STEP 2: Get all user IDs
      const userIds = memberIds.map((m: any) => m.user_id)
      console.log(`📍 Found ${userIds.length} member IDs`)

      // ✅ STEP 3: Query profiles for those user IDs
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, username, display_name, status, last_seen")
        .in("id", userIds)

      if (profileError) {
        console.error("❌ Error loading profiles:", profileError)
        setError(profileError.message)
        throw profileError
      }

      if (!profiles) {
        console.warn("⚠️ No profiles found")
        setUsers([])
        setFilteredUsers([])
        return
      }

      // ✅ STEP 4: Merge member data with profile data - WITH PROPER TYPING
      const transformedUsers: User[] = memberIds
        .map((member: any) => {
          const profile = profiles.find((p: any) => p.id === member.user_id)
          if (!profile) return null

          return {
            id: profile.id || "unknown",
            username: profile.username || "unknown",
            display_name:
              profile.display_name || profile.username || "Anonymous",
            status: getValidStatus(profile.status),
            last_seen: profile.last_seen || undefined,
          } as User
        })
        .filter((user: any) => user !== null)
        .sort((a, b) => {
          // Sort: online first, then away, then offline
          const statusOrder = { online: 0, away: 1, offline: 2 }
          return (
            (statusOrder[a.status as keyof typeof statusOrder] || 2) -
            (statusOrder[b.status as keyof typeof statusOrder] || 2)
          )
        })

      console.log(`✅ Successfully loaded ${transformedUsers.length} users`)
      setUsers(transformedUsers)
      setFilteredUsers(transformedUsers)

      // Calculate stats
      const onlineCount = transformedUsers.filter(
        (u) => u.status === "online"
      ).length
      const awayCount = transformedUsers.filter(
        (u) => u.status === "away"
      ).length
      const offlineCount = transformedUsers.filter(
        (u) => u.status === "offline"
      ).length

      setStats({
        total: transformedUsers.length,
        online: onlineCount,
        away: awayCount,
        offline: offlineCount,
      })

      setError(null)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error"
      setError(errorMessage)
      console.error("Error loading room users:", err)
      toast({
        title: "Error Loading Users",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }, [roomId, toast])

  /**
   * Subscribe to profile changes in real-time
   */
  const subscribeToPresence = useCallback(() => {
    if (!roomId) return

    console.log(`🔔 Subscribing to presence changes for room: ${roomId}`)

    // Subscribe to profile changes
    const channel = supabase
      .channel(`presence:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        (payload) => {
          console.log("👁️ Presence update received:", payload.eventType)
          loadRoomUsers()
        }
      )
      .subscribe()

    return () => {
      console.log("🔕 Unsubscribing from presence changes")
      supabase.removeChannel(channel)
    }
  }, [roomId, loadRoomUsers])

  /**
   * Handle search
   */
  const handleSearch = (query: string) => {
    setSearchQuery(query)

    if (!query.trim()) {
      setFilteredUsers(users)
    } else {
      const lowerQuery = query.toLowerCase()
      const filtered = users.filter(
        (user) =>
          user.username.toLowerCase().includes(lowerQuery) ||
          user.display_name.toLowerCase().includes(lowerQuery)
      )
      setFilteredUsers(filtered)
      console.log(`🔍 Search: found ${filtered.length} matches for "${query}"`)
    }
  }

  /**
   * Send direct message to user
   */
  const sendDirectMessage = useCallback(
    async (userId: string, username: string) => {
      try {
        console.log(`💬 Opening DM with user: ${userId}`)
        toast({
          title: "Direct Message",
          description: `Opening conversation with @${username}...`,
        })
        // DM feature implementation coming soon
      } catch (err) {
        console.error("Error sending message:", err)
        toast({
          title: "Error",
          description: "Failed to open direct message",
          variant: "destructive",
        })
      }
    },
    [toast]
  )

  /**
   * View user profile
   */
  const viewUserProfile = useCallback(
    (userId: string, username: string) => {
      console.log(`👤 Viewing profile for: ${userId}`)
      toast({
        title: "User Profile",
        description: `Viewing profile for @${username}...`,
      })
      // Profile view implementation coming soon
    },
    [toast]
  )

  // Load users on mount
  useEffect(() => {
    loadRoomUsers()
  }, [loadRoomUsers])

  // Subscribe to real-time updates
  useEffect(() => {
    const unsubscribe = subscribeToPresence()
    return unsubscribe
  }, [subscribeToPresence])

  // Auto-refresh users every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      console.log("🔄 Auto-refreshing user list...")
      loadRoomUsers()
    }, 30000)

    return () => clearInterval(interval)
  }, [loadRoomUsers])

  if (!roomId) {
    return (
      <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl flex items-center justify-center shadow-lg">
        <div className="text-center text-muted-foreground space-y-3 p-8">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
            <Users className="h-12 w-12 mx-auto relative text-primary" />
          </div>
          <p className="text-sm font-medium">Select a room to view members</p>
          <p className="text-xs text-muted-foreground">
            Members will appear here once you join a room
          </p>
        </div>
      </Card>
    )
  }

  return (
    <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden flex flex-col shadow-lg">
      {/* Header */}
      <div className="p-4 border-b border-border bg-gradient-to-r from-primary/5 to-accent/5">
        <h2 className="text-lg font-bold text-foreground flex items-center gap-2 mb-3">
          <Users className="h-5 w-5 text-primary" />
          Members ({stats.total})
        </h2>

        {/* Search */}
        <Input
          placeholder="Search members..."
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          className="rounded-xl h-9 text-sm bg-background/50 border-border focus:border-primary transition-colors"
        />

        {/* Stats */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1 p-2 bg-muted/50 rounded-lg hover:bg-muted/70 transition-colors">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <span className="text-muted-foreground">
              Online:{" "}
              <span className="font-semibold text-foreground">{stats.online}</span>
            </span>
          </div>
          <div className="flex items-center gap-1 p-2 bg-muted/50 rounded-lg hover:bg-muted/70 transition-colors">
            <div className="w-2 h-2 bg-yellow-500 rounded-full" />
            <span className="text-muted-foreground">
              Away: <span className="font-semibold text-foreground">{stats.away}</span>
            </span>
          </div>
          <div className="flex items-center gap-1 p-2 bg-muted/50 rounded-lg hover:bg-muted/70 transition-colors">
            <div className="w-2 h-2 bg-gray-500 rounded-full" />
            <span className="text-muted-foreground">
              Offline:{" "}
              <span className="font-semibold text-foreground">{stats.offline}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mx-3 mt-3 p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-sm text-red-600 dark:text-red-200">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Users List */}
      <ScrollArea className="flex-1">
        <div className="p-4 space-y-2">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Loading members...</p>
              </div>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="h-12 w-12 opacity-30 mx-auto mb-3" />
              <p className="text-sm font-medium">
                {searchQuery
                  ? "No members match your search"
                  : "No members in this room"}
              </p>
              {searchQuery && (
                <p className="text-xs text-muted-foreground mt-1">
                  Try a different search term
                </p>
              )}
            </div>
          ) : (
            filteredUsers.map((user, index) => (
              <UserCard
                key={user.id}
                user={user}
                isCurrentUser={user.id === currentUserId}
                index={index}
                onMessage={() => sendDirectMessage(user.id, user.username)}
                onViewProfile={() => viewUserProfile(user.id, user.username)}
              />
            ))
          )}
        </div>
      </ScrollArea>

      {/* Footer Stats */}
      {users.length > 0 && (
        <div className="p-3 border-t border-border bg-muted/30 text-xs text-muted-foreground space-y-1">
          <div className="flex items-center justify-between">
            <span>Total Members</span>
            <Badge variant="secondary" className="rounded-full">
              {stats.total}
            </Badge>
          </div>
          {filteredUsers.length !== stats.total && (
            <div className="flex items-center justify-between pt-2 border-t border-border/50">
              <span>Showing</span>
              <Badge variant="outline" className="rounded-full text-xs">
                {filteredUsers.length}/{stats.total}
              </Badge>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

/**
 * User Card Component
 */
interface UserCardProps {
  user: User
  isCurrentUser: boolean
  index: number
  onMessage: () => void
  onViewProfile: () => void
}

const UserCard = ({
  user,
  isCurrentUser,
  index,
  onMessage,
  onViewProfile,
}: UserCardProps) => {
  const getStatusIcon = (status: string) => {
    switch (status) {
      case "online":
        return <Zap className="h-3 w-3 text-green-500" />
      case "away":
        return <Clock className="h-3 w-3 text-yellow-500" />
      default:
        return null
    }
  }

  const formatLastSeen = (lastSeen?: string) => {
    if (!lastSeen) return ""
    try {
      const date = new Date(lastSeen)
      const now = new Date()
      const diffMinutes = Math.floor((now.getTime() - date.getTime()) / 60000)

      if (diffMinutes < 1) return "now"
      if (diffMinutes < 60) return `${diffMinutes}m ago`

      const diffHours = Math.floor(diffMinutes / 60)
      if (diffHours < 24) return `${diffHours}h ago`

      return date.toLocaleDateString([], {
        month: "short",
        day: "numeric",
      })
    } catch {
      return ""
    }
  }

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted/50 transition-all duration-200 group"
      style={{
        animation: `fadeIn 0.3s ease-out ${index * 0.05}s both`,
      }}
    >
      {/* Avatar */}
      <div className="relative flex-shrink-0">
        <Avatar className="h-10 w-10 ring-2 ring-background">
          <AvatarFallback className="bg-gradient-to-br from-primary to-accent text-primary-foreground text-sm font-semibold">
            {user.username.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>

        {/* Status Indicator */}
        {user.status === "online" && (
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full border-2 border-background animate-pulse" />
        )}
        {user.status === "away" && (
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-yellow-500 rounded-full border-2 border-background" />
        )}
      </div>

      {/* User Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold text-foreground truncate">
            {user.display_name}
          </p>
          {isCurrentUser && (
            <Badge
              variant="outline"
              className="text-xs rounded-full bg-primary/10 border-primary/20 text-primary flex-shrink-0"
            >
              You
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground truncate">
            @{user.username}
          </p>
          {user.last_seen && user.status === "offline" && (
            <p className="text-xs text-muted-foreground flex-shrink-0">
              {formatLastSeen(user.last_seen)}
            </p>
          )}
        </div>
      </div>

      {/* Status Badge */}
      <Badge
        variant={user.status === "online" ? "default" : "secondary"}
        className={`text-xs rounded-full flex-shrink-0 ${
          user.status === "online"
            ? "bg-gradient-to-r from-green-500 to-emerald-500 text-white border-0"
            : user.status === "away"
              ? "bg-gradient-to-r from-yellow-500 to-amber-500 text-white border-0"
              : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
        }`}
      >
        <span className="flex items-center gap-1 capitalize">
          {getStatusIcon(user.status)}
          {user.status}
        </span>
      </Badge>

      {/* Actions Menu */}
      {!isCurrentUser && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-lg h-8 w-8 p-0 hover:bg-muted"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-xl w-48">
            <DropdownMenuItem
              onClick={onMessage}
              className="flex items-center gap-2 cursor-pointer"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Send Message</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onViewProfile}
              className="flex items-center gap-2 cursor-pointer"
            >
              <User className="h-4 w-4" />
              <span>View Profile</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

export default UserList
