import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Plus, Hash, Lock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

interface Room {
  id: string;
  name: string;
  description: string;
  is_private: boolean;
}

interface RoomListProps {
  userId: string;
  selectedRoomId: string | null;
  onRoomSelect: (roomId: string, roomName: string) => void;
}

const RoomList = ({ userId, selectedRoomId, onRoomSelect }: RoomListProps) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [userRooms, setUserRooms] = useState<string[]>([]);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomDesc, setNewRoomDesc] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadRooms();
    loadUserRooms();
  }, []);

  const loadRooms = async () => {
    const { data, error } = await supabase
      .from("chat_rooms")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      toast({
        title: "Error loading rooms",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setRooms(data || []);
    }
  };

  const loadUserRooms = async () => {
    const { data, error } = await supabase
      .from("room_members")
      .select("room_id")
      .eq("user_id", userId);

    if (error) {
      toast({
        title: "Error loading user rooms",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setUserRooms(data?.map((r) => r.room_id) || []);
    }
  };

  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;

    const { data: room, error: roomError } = await supabase
      .from("chat_rooms")
      .insert({
        name: newRoomName,
        description: newRoomDesc,
        is_private: isPrivate,
        created_by: userId,
      })
      .select()
      .single();

    if (roomError) {
      toast({
        title: "Error creating room",
        description: roomError.message,
        variant: "destructive",
      });
      return;
    }

    const { error: memberError } = await supabase.from("room_members").insert({
      room_id: room.id,
      user_id: userId,
      role: "admin",
    });

    if (memberError) {
      toast({
        title: "Error joining room",
        description: memberError.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Room created!",
        description: `Successfully created ${newRoomName}`,
      });
      setNewRoomName("");
      setNewRoomDesc("");
      setIsPrivate(false);
      setDialogOpen(false);
      loadRooms();
      loadUserRooms();
    }
  };

  const joinRoom = async (roomId: string) => {
    const { error } = await supabase.from("room_members").insert({
      room_id: roomId,
      user_id: userId,
    });

    if (error) {
      toast({
        title: "Error joining room",
        description: error.message,
        variant: "destructive",
      });
    } else {
      loadUserRooms();
    }
  };

  return (
    <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-border flex items-center justify-between bg-gradient-to-r from-primary/5 to-accent/5">
        <h2 className="text-lg font-display font-bold text-foreground">Rooms</h2>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button 
              size="icon" 
              variant="ghost"
              className="hover:bg-primary hover:text-primary-foreground transition-all duration-200 rounded-xl"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </DialogTrigger>
          <DialogContent className="rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-2xl font-display">Create New Room</DialogTitle>
            </DialogHeader>
            <form onSubmit={createRoom} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="room-name">Room Name</Label>
                <Input
                  id="room-name"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="general"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="room-desc">Description</Label>
                <Input
                  id="room-desc"
                  value={newRoomDesc}
                  onChange={(e) => setNewRoomDesc(e.target.value)}
                  placeholder="General discussion"
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="private-room">Private Room</Label>
                <Switch
                  id="private-room"
                  checked={isPrivate}
                  onCheckedChange={setIsPrivate}
                />
              </div>
              <Button 
                type="submit" 
                className="w-full bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity rounded-xl h-12 font-semibold"
              >
                Create Room
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <ScrollArea className="h-[calc(100%-73px)]">
        <div className="p-2 space-y-1">
          {rooms.map((room) => {
            const isMember = userRooms.includes(room.id);
            return (
              <div key={room.id} className="flex items-center gap-2 animate-slide-in">
                <Button
                  variant={selectedRoomId === room.id ? "secondary" : "ghost"}
                  className={`flex-1 justify-start text-left rounded-xl transition-all duration-200 ${
                    selectedRoomId === room.id 
                      ? "bg-gradient-to-r from-primary/20 to-accent/20 border border-primary/30" 
                      : "hover:bg-muted/50"
                  }`}
                  onClick={() => {
                    if (isMember) {
                      onRoomSelect(room.id, room.name);
                    }
                  }}
                  disabled={!isMember}
                >
                  {room.is_private ? (
                    <Lock className="h-4 w-4 mr-2 text-amber-500" />
                  ) : (
                    <Hash className="h-4 w-4 mr-2 text-primary" />
                  )}
                  <span className="truncate font-medium">{room.name}</span>
                </Button>
                {!isMember && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => joinRoom(room.id)}
                    className="rounded-xl hover:bg-primary hover:text-primary-foreground transition-all duration-200"
                  >
                    Join
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </Card>
  );
};

export default RoomList;