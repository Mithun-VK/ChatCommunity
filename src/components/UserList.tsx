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
      <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl flex items-center justify-center">
        <div className="text-center text-muted-foreground space-y-3 p-8">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
            <Users className="h-12 w-12 mx-auto relative text-primary" />
          </div>
          <p className="text-sm font-medium">Select a room to view members</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-border bg-gradient-to-r from-primary/5 to-accent/5">
        <h2 className="text-lg font-display font-bold text-foreground flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          Members ({users.length})
        </h2>
      </div>

      <ScrollArea className="h-[calc(100%-73px)]">
        <div className="p-4 space-y-2">
          {users.map((user, index) => (
            <div 
              key={user.id} 
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted/50 transition-all duration-200 animate-fade-in"
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <div className="relative">
                <Avatar className="h-10 w-10 ring-2 ring-background">
                  <AvatarFallback className="bg-gradient-to-br from-primary to-accent text-primary-foreground text-sm font-semibold">
                    {user.username.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {user.status === "online" && (
                  <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full border-2 border-background animate-pulse" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">
                  {user.display_name || user.username}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  @{user.username}
                </p>
              </div>
              <Badge
                variant={user.status === "online" ? "default" : "secondary"}
                className={`text-xs rounded-full ${
                  user.status === "online" 
                    ? "bg-gradient-to-r from-green-500 to-emerald-500" 
                    : ""
                }`}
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