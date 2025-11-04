/* eslint-disable @typescript-eslint/no-explicit-any */
// src/components/RoomList.tsx
import { useState, useEffect, useCallback } from "react"
import { Card } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Plus,
  Hash,
  Loader2,
  AlertCircle,
  Trash2,
  Users,
  LogOut,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Label } from "@/components/ui/label"
import { supabase } from "@/integrations/supabase/client"

interface Room {
  id: string
  name: string
  description?: string
  created_by?: string
  member_count?: number
  created_at?: string
}

interface RoomListProps {
  userId: string
  selectedRoomId: string | null
  onRoomSelect: (roomId: string, roomName: string) => void
  onRoomCreated?: (room: Room) => void
  isWebSocketConnected?: boolean
}

const RoomList = ({
  userId,
  selectedRoomId,
  onRoomSelect,
  onRoomCreated,
  isWebSocketConnected = false,
}: RoomListProps) => {
  // State
  const [rooms, setRooms] = useState<Room[]>([])
  const [userRooms, setUserRooms] = useState<Set<string>>(new Set())
  const [newRoomName, setNewRoomName] = useState("")
  const [newRoomDesc, setNewRoomDesc] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [roomToDelete, setRoomToDelete] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [roomStats, setRoomStats] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  const { toast } = useToast()
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000"

  /**
   * Load rooms from Supabase (using "rooms" table)
   */
  const loadRooms = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      console.log("📋 Loading rooms from Supabase...")

      // ✅ FIXED: Use "rooms" not "chat_rooms"
      const { data, error: fetchError } = await supabase
        .from("rooms")
        .select(
          `
          id,
          name,
          description,
          created_by,
          created_at,
          room_members(id)
        `
        )
        .order("created_at", { ascending: false })

      if (fetchError) {
        console.error("❌ Error loading rooms:", fetchError)
        throw fetchError
      }

      const transformedRooms: Room[] = (data || []).map((room: any) => ({
        id: room.id,
        name: room.name,
        description: room.description,
        created_by: room.created_by,
        member_count: room.room_members?.length || 0,
        created_at: room.created_at,
      }))

      console.log(`✅ Loaded ${transformedRooms.length} rooms`)
      setRooms(transformedRooms)

      // Fetch backend stats
      try {
        const statsResponse = await fetch(`${API_BASE_URL}/stats`)
        if (statsResponse.ok) {
          const statsData = await statsResponse.json()
          setRoomStats(statsData.rooms)
        }
      } catch {
        console.warn("Could not fetch backend stats")
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error"
      setError(errorMessage)
      console.error("Error loading rooms:", err)
      toast({
        title: "Error Loading Rooms",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }, [API_BASE_URL, toast])

  /**
   * Load user's joined rooms from Supabase
   */
  const loadUserRooms = useCallback(async () => {
    try {
      console.log(`📋 Loading user rooms for: ${userId}`)

      const { data, error: fetchError } = await supabase
        .from("room_members")
        .select("room_id")
        .eq("user_id", userId)

      if (fetchError) {
        console.error("❌ Error loading user rooms:", fetchError)
        return
      }

      const roomIds = new Set((data || []).map((rm: any) => rm.room_id))
      console.log(`✅ User is member of ${roomIds.size} rooms`)
      setUserRooms(roomIds)
    } catch (err) {
      console.error("Error loading user rooms:", err)
    }
  }, [userId])

  /**
   * Create new room in Supabase
   */
  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!newRoomName.trim()) {
      toast({
        title: "Validation Error",
        description: "Room name is required",
        variant: "destructive",
      })
      return
    }

    setIsCreating(true)

    try {
      console.log(`🆕 Creating room: ${newRoomName}`)

      const roomId = `room-${Date.now()}-${Math.random().toString(36).substring(7)}`

      // ✅ FIXED: Use "rooms" not "chat_rooms", removed is_private
      const { data: roomData, error: roomError } = await supabase
        .from("rooms")
        .insert({
          id: roomId,
          name: newRoomName,
          description: newRoomDesc,
          created_by: userId,
        })
        .select()
        .single()

      if (roomError) throw roomError

      // Add creator as member
      const { error: memberError } = await supabase
        .from("room_members")
        .insert({
          room_id: roomId,
          user_id: userId,
        })

      if (memberError) throw memberError

      console.log(`✅ Room created: ${roomId}`)

      toast({
        title: "Room Created!",
        description: `"${newRoomName}" has been created`,
      })

      // Add to local state
      const newRoom: Room = {
        id: roomId,
        name: newRoomName,
        description: newRoomDesc,
        created_by: userId,
        member_count: 1,
      }

      setRooms((prev) => [newRoom, ...prev])

      // Add to user rooms
      const updatedUserRooms = new Set(userRooms)
      updatedUserRooms.add(roomId)
      setUserRooms(updatedUserRooms)

      onRoomCreated?.(newRoom)

      // Reset form
      setNewRoomName("")
      setNewRoomDesc("")
      setDialogOpen(false)

      // Auto-select
      onRoomSelect(roomId, newRoomName)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error"
      console.error("Error creating room:", err)
      toast({
        title: "Error Creating Room",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsCreating(false)
    }
  }

  /**
   * Join existing room
   */
  const joinRoom = useCallback(
    async (roomId: string, roomName: string) => {
      try {
        console.log(`👋 Joining room: ${roomId}`)

        // Check if already member
        const { data: existing, error: checkError } = await supabase
          .from("room_members")
          .select("id")
          .eq("room_id", roomId)
          .eq("user_id", userId)
          .single()

        if (checkError && checkError.code !== "PGRST116") {
          throw checkError
        }

        if (!existing) {
          // Add member
          const { error: joinError } = await supabase
            .from("room_members")
            .insert({
              room_id: roomId,
              user_id: userId,
            })

          if (joinError) throw joinError
          console.log(`✅ Joined: ${roomId}`)
        }

        // Update local state
        const updatedUserRooms = new Set(userRooms)
        updatedUserRooms.add(roomId)
        setUserRooms(updatedUserRooms)

        toast({
          title: "Joined!",
          description: `You've joined ${roomName}`,
        })

        onRoomSelect(roomId, roomName)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error"
        console.error("Error joining room:", err)
        toast({
          title: "Error Joining Room",
          description: errorMessage,
          variant: "destructive",
        })
      }
    },
    [userId, userRooms, toast, onRoomSelect]
  )

  /**
   * Leave room
   */
  const leaveRoom = useCallback(
    async (roomId: string, roomName: string) => {
      try {
        console.log(`👋 Leaving room: ${roomId}`)

        // Remove member
        const { error } = await supabase
          .from("room_members")
          .delete()
          .eq("room_id", roomId)
          .eq("user_id", userId)

        if (error) throw error

        // Update local state
        const updatedUserRooms = new Set(userRooms)
        updatedUserRooms.delete(roomId)
        setUserRooms(updatedUserRooms)

        if (selectedRoomId === roomId) {
          onRoomSelect("", "")
        }

        toast({
          title: "Left Room",
          description: `You've left ${roomName}`,
        })

        console.log(`✅ Left: ${roomId}`)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error"
        console.error("Error leaving room:", err)
        toast({
          title: "Error Leaving Room",
          description: errorMessage,
          variant: "destructive",
        })
      }
    },
    [userId, userRooms, selectedRoomId, onRoomSelect, toast]
  )

  /**
   * Delete room
   */
  const deleteRoom = useCallback(
    async (roomId: string) => {
      setIsDeleting(true)

      try {
        console.log(`🗑️ Deleting room: ${roomId}`)

        // ✅ FIXED: Use "rooms" not "chat_rooms"
        const { error } = await supabase.from("rooms").delete().eq("id", roomId)

        if (error) throw error

        // Update local state
        setRooms((prev) => prev.filter((r) => r.id !== roomId))

        const updatedUserRooms = new Set(userRooms)
        updatedUserRooms.delete(roomId)
        setUserRooms(updatedUserRooms)

        if (selectedRoomId === roomId) {
          onRoomSelect("", "")
        }

        toast({
          title: "Room Deleted",
          description: "The room has been permanently deleted",
        })

        setDeleteDialogOpen(false)
        setRoomToDelete(null)

        console.log(`✅ Deleted: ${roomId}`)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error"
        console.error("Error deleting room:", err)
        toast({
          title: "Error Deleting Room",
          description: errorMessage,
          variant: "destructive",
        })
      } finally {
        setIsDeleting(false)
      }
    },
    [userRooms, selectedRoomId, onRoomSelect, toast]
  )

  // Load on mount
  useEffect(() => {
    loadRooms()
    loadUserRooms()

    // Reload every 10 seconds
    const interval = setInterval(() => {
      loadRooms()
      loadUserRooms()
    }, 10000)

    return () => clearInterval(interval)
  }, [loadRooms, loadUserRooms])

  // Filter rooms
  const filteredRooms = rooms.filter((room) =>
    room.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const myRooms = filteredRooms.filter((room) => userRooms.has(room.id))
  const availableRooms = filteredRooms.filter((room) => !userRooms.has(room.id))

  return (
    <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden flex flex-col shadow-lg">
      {/* Header */}
      <div className="p-4 border-b border-border bg-gradient-to-r from-primary/5 to-accent/5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Hash className="h-5 w-5" />
            Rooms
          </h2>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="hover:bg-primary hover:text-primary-foreground rounded-xl"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-2xl">
              <DialogHeader>
                <DialogTitle>Create New Room</DialogTitle>
              </DialogHeader>
              <form onSubmit={createRoom} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="room-name">Room Name *</Label>
                  <Input
                    id="room-name"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="e.g., general, announcements"
                    disabled={isCreating}
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-desc">Description</Label>
                  <Input
                    id="room-desc"
                    value={newRoomDesc}
                    onChange={(e) => setNewRoomDesc(e.target.value)}
                    placeholder="What is this room about?"
                    disabled={isCreating}
                    className="rounded-xl"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={isCreating || !newRoomName.trim()}
                  className="w-full bg-gradient-to-r from-primary to-accent rounded-xl h-11 font-semibold"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Room"
                  )}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Search */}
        <Input
          placeholder="Search rooms..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="rounded-xl h-9 text-sm bg-background/50"
        />

        {/* Status */}
        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          {isWebSocketConnected ? (
            <>
              <div className="w-2 h-2 bg-green-600 rounded-full animate-pulse" />
              <span>Backend connected</span>
            </>
          ) : (
            <>
              <div className="w-2 h-2 bg-yellow-600 rounded-full animate-pulse" />
              <span>Offline mode</span>
            </>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mx-3 mt-3 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Rooms List */}
      <ScrollArea className="flex-1">
        <div className="p-3 space-y-2">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : rooms.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Hash className="h-12 w-12 opacity-30 mx-auto mb-2" />
              <p className="text-sm">No rooms available</p>
            </div>
          ) : (
            <>
              {/* My Rooms */}
              {myRooms.length > 0 && (
                <>
                  <div className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase">
                    My Rooms ({myRooms.length})
                  </div>
                  <div className="space-y-1">
                    {myRooms.map((room) => (
                      <RoomItem
                        key={room.id}
                        room={room}
                        isSelected={selectedRoomId === room.id}
                        isMember={true}
                        onSelect={() => onRoomSelect(room.id, room.name)}
                        onLeave={() => leaveRoom(room.id, room.name)}
                        onDelete={() => {
                          setRoomToDelete(room.id)
                          setDeleteDialogOpen(true)
                        }}
                        userId={userId}
                        isCreatedByUser={room.created_by === userId}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* Available Rooms */}
              {availableRooms.length > 0 && (
                <>
                  <div className="px-2 py-3 text-xs font-semibold text-muted-foreground uppercase border-t border-border mt-2">
                    Available Rooms ({availableRooms.length})
                  </div>
                  <div className="space-y-1">
                    {availableRooms.map((room) => (
                      <RoomItem
                        key={room.id}
                        room={room}
                        isSelected={false}
                        isMember={false}
                        onSelect={() => joinRoom(room.id, room.name)}
                        userId={userId}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </ScrollArea>

      {/* Footer Stats */}
      {(roomStats || rooms.length > 0) && (
        <div className="p-3 border-t border-border bg-muted/30 text-xs text-muted-foreground space-y-1">
          <div className="flex justify-between">
            <span>Rooms:</span>
            <Badge variant="secondary">{rooms.length}</Badge>
          </div>
          <div className="flex justify-between">
            <span>Joined:</span>
            <Badge variant="secondary">{userRooms.size}</Badge>
          </div>
        </div>
      )}

      {/* Delete Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Room?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The room and all messages will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-2">
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (roomToDelete) deleteRoom(roomToDelete)
              }}
              disabled={isDeleting}
              className="rounded-xl bg-red-600 hover:bg-red-700"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/**
 * Room Item Component
 */
interface RoomItemProps {
  room: Room
  isSelected: boolean
  isMember: boolean
  onSelect: () => void
  onLeave?: () => void
  onDelete?: () => void
  userId: string
  isCreatedByUser?: boolean
}

const RoomItem = ({
  room,
  isSelected,
  isMember,
  onSelect,
  onLeave,
  onDelete,
  userId,
  isCreatedByUser = false,
}: RoomItemProps) => {
  return (
    <div className="flex items-center gap-2 group">
      <Button
        variant={isSelected ? "secondary" : "ghost"}
        className={`flex-1 justify-start text-left rounded-xl h-10 ${
          isSelected
            ? "bg-gradient-to-r from-primary/20 to-accent/20 border border-primary/30"
            : "hover:bg-muted/50"
        } ${!isMember ? "opacity-70" : ""}`}
        onClick={onSelect}
        disabled={!isMember}
      >
        <Hash className="h-4 w-4 mr-2 text-primary flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="truncate font-medium text-sm">{room.name}</span>
          {room.description && (
            <p className="text-xs text-muted-foreground truncate">{room.description}</p>
          )}
        </div>
        {room.member_count !== undefined && (
          <Badge variant="outline" className="ml-2 text-xs">
            <Users className="h-3 w-3 mr-1" />
            {room.member_count}
          </Badge>
        )}
      </Button>

      {/* Actions */}
      {isMember ? (
        <>
          {isCreatedByUser && onDelete && (
            <Button
              size="sm"
              variant="ghost"
              className="opacity-0 group-hover:opacity-100 rounded-xl text-red-600 hover:bg-red-50"
              onClick={onDelete}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          {onLeave && !isCreatedByUser && (
            <Button
              size="sm"
              variant="outline"
              className="opacity-0 group-hover:opacity-100 rounded-xl text-xs"
              onClick={onLeave}
            >
              <LogOut className="h-3 w-3" />
            </Button>
          )}
        </>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="rounded-xl text-xs hover:bg-primary hover:text-primary-foreground"
          onClick={onSelect}
        >
          Join
        </Button>
      )}
    </div>
  )
}

export default RoomList
