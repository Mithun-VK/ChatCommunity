import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { LogOut, MessageSquare } from "lucide-react";
import RoomList from "@/components/RoomList";
import ChatRoom from "@/components/ChatRoom";
import UserList from "@/components/UserList";
import { useToast } from "@/hooks/use-toast";

const Index = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedRoomName, setSelectedRoomName] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkUser();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        navigate("/auth");
      }
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (user) {
      loadProfile();
      updatePresence("online");
    }
  }, [user]);

  const checkUser = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      navigate("/auth");
    } else {
      setUser(session.user);
    }
    setLoading(false);
  };

  const loadProfile = async () => {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (data) {
      setProfile(data);
    }
  };

  const updatePresence = async (status: string) => {
    if (!user) return;
    await supabase
      .from("profiles")
      .update({ status, last_seen: new Date().toISOString() })
      .eq("id", user.id);
  };

  const handleSignOut = async () => {
    await updatePresence("offline");
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast({
        title: "Error signing out",
        description: error.message,
        variant: "destructive",
      });
    } else {
      navigate("/auth");
    }
  };

  const handleRoomSelect = (roomId: string, roomName: string) => {
    setSelectedRoomId(roomId);
    setSelectedRoomName(roomName);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <MessageSquare className="h-12 w-12 mx-auto mb-4 text-primary animate-pulse" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) return null;

  return (
    <div className="h-screen flex flex-col bg-background">
      <header className="border-b border-border bg-card px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-glow">
              <MessageSquare className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">
                Multithreaded Chat Server
              </h1>
              <p className="text-sm text-muted-foreground">
                Logged in as @{profile.username}
              </p>
            </div>
          </div>
          <Button onClick={handleSignOut} variant="outline" size="sm">
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </header>

      <div className="flex-1 flex gap-4 p-4 overflow-hidden">
        <div className="w-64 flex-shrink-0">
          <RoomList
            userId={user.id}
            selectedRoomId={selectedRoomId}
            onRoomSelect={handleRoomSelect}
          />
        </div>

        <div className="flex-1 min-w-0">
          {selectedRoomId ? (
            <ChatRoom
              roomId={selectedRoomId}
              roomName={selectedRoomName}
              userId={user.id}
              username={profile.username}
            />
          ) : (
            <div className="h-full flex items-center justify-center border border-border rounded-lg bg-card">
              <div className="text-center text-muted-foreground">
                <MessageSquare className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <h2 className="text-2xl font-semibold mb-2">
                  Welcome to Chat Server
                </h2>
                <p>Select a room from the sidebar to start chatting</p>
              </div>
            </div>
          )}
        </div>

        <div className="w-64 flex-shrink-0">
          <UserList roomId={selectedRoomId} />
        </div>
      </div>
    </div>
  );
};

export default Index;