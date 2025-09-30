import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Users } from "lucide-react";

interface User {
  id: string;
  username: string;
  display_name: string;
  status: string;
}

interface UserListProps {
  roomId: string | null;
}

const UserList = ({ roomId }: UserListProps) => {
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    if (roomId) {
      loadRoomUsers();
      subscribeToPresence();
    }
  }, [roomId]);

  const loadRoomUsers = async () => {
    if (!roomId) return;

    const { data, error } = await supabase
      .from("room_members")
      .select(`
        user_id,
        profiles!room_members_user_id_fkey (
          id,
          username,
          display_name,
          status
        )
      `)
      .eq("room_id", roomId);

    if (!error && data) {
      setUsers(data.map((d: any) => d.profiles));
    }
  };

  const subscribeToPresence = () => {
    if (!roomId) return;

    const channel = supabase
      .channel(`presence:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        () => {
          loadRoomUsers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  if (!roomId) {
    return (
      <Card className="h-full border-border bg-card flex items-center justify-center">
        <div className="text-center text-muted-foreground">
          <Users className="h-8 w-8 mx-auto mb-2" />
          <p className="text-sm">Select a room to view users</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="h-full border-border bg-card">
      <div className="p-4 border-b border-border">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <Users className="h-5 w-5" />
          Members ({users.length})
        </h2>
      </div>

      <ScrollArea className="h-[calc(100%-73px)]">
        <div className="p-4 space-y-3">
          {users.map((user) => (
            <div key={user.id} className="flex items-center gap-3">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                  {user.username.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {user.display_name || user.username}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  @{user.username}
                </p>
              </div>
              <Badge
                variant={user.status === "online" ? "default" : "secondary"}
                className="text-xs"
              >
                {user.status}
              </Badge>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
};

export default UserList;