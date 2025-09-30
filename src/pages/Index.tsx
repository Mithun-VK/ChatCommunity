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
      <header className="border-b border-border bg-card/50 backdrop-blur-xl px-6 py-4 animate-fade-in">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary via-accent to-primary animate-glow-pulse flex items-center justify-center">
              <MessageSquare className="w-6 h-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-display font-bold text-foreground tracking-tight">
                Chat Server
              </h1>
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                @{profile.username}
              </p>
            </div>
          </div>
          <Button 
            onClick={handleSignOut} 
            variant="outline" 
            size="sm"
            className="hover:bg-destructive hover:text-destructive-foreground transition-all duration-200"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </header>

      <div className="flex-1 flex gap-4 p-4 overflow-hidden animate-slide-up">
        <div className="w-64 flex-shrink-0">
          <RoomList
            userId={user.id}
            selectedRoomId={selectedRoomId}
            onRoomSelect={handleRoomSelect}
          />
        </div>

        <div className="flex-1 min-w-0 animate-fade-in">
          {selectedRoomId ? (
            <ChatRoom
              roomId={selectedRoomId}
              roomName={selectedRoomName}
              userId={user.id}
              username={profile.username}
            />
          ) : (
            <div className="h-full flex items-center justify-center border border-border rounded-2xl bg-gradient-to-br from-card to-card/50 backdrop-blur-sm">
              <div className="text-center text-muted-foreground animate-slide-up space-y-6 p-8">
                <div className="relative">
                  <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full" />
                  <MessageSquare className="h-20 w-20 mx-auto relative text-primary animate-glow-pulse" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-3xl font-display font-bold text-foreground">
                    Welcome to Chat Server
                  </h2>
                  <p className="text-lg">Select a room from the sidebar to start chatting</p>
                </div>
                <div className="flex items-center justify-center gap-2 text-sm">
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

        <div className="w-64 flex-shrink-0">
          <UserList roomId={selectedRoomId} />
        </div>
      </div>
    </div>
  );
};

export default Index;