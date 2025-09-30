import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Send, Lock, Hash } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";

interface Message {
  id: string;
  content: string;
  sender_id: string;
  created_at: string;
  is_private: boolean;
  profiles: {
    username: string;
    display_name: string;
  };
}

interface ChatRoomProps {
  roomId: string;
  roomName: string;
  userId: string;
  username: string;
}

const ChatRoom = ({ roomId, roomName, userId, username }: ChatRoomProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const { toast } = useToast();
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    loadMessages();
    subscribeToMessages();
    subscribeToTyping();
  }, [roomId]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const loadMessages = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select(`
        id,
        content,
        sender_id,
        created_at,
        is_private,
        profiles!messages_sender_id_fkey (
          username,
          display_name
        )
      `)
      .eq("room_id", roomId)
      .eq("is_private", false)
      .order("created_at", { ascending: true });

    if (error) {
      toast({
        title: "Error loading messages",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setMessages(data || []);
    }
  };

  const subscribeToMessages = () => {
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const { data } = await supabase
            .from("profiles")
            .select("username, display_name")
            .eq("id", payload.new.sender_id)
            .single();

          if (data) {
            setMessages((prev) => [
              ...prev,
              { ...payload.new, profiles: data } as Message,
            ]);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const subscribeToTyping = () => {
    const channel = supabase
      .channel(`typing:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "typing_indicators",
          filter: `room_id=eq.${roomId}`,
        },
        async (payload: any) => {
          const newRecord = payload.new as { user_id: string; is_typing: boolean };
          if (newRecord.user_id === userId) return;

          const { data } = await supabase
            .from("profiles")
            .select("username")
            .eq("id", newRecord.user_id)
            .single();

          if (data && newRecord.is_typing) {
            setTypingUsers((prev) => [...new Set([...prev, data.username])]);
          } else if (data) {
            setTypingUsers((prev) => prev.filter((u) => u !== data.username));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const handleTyping = () => {
    supabase
      .from("typing_indicators")
      .upsert({
        room_id: roomId,
        user_id: userId,
        is_typing: true,
        updated_at: new Date().toISOString(),
      })
      .then();

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      supabase
        .from("typing_indicators")
        .upsert({
          room_id: roomId,
          user_id: userId,
          is_typing: false,
          updated_at: new Date().toISOString(),
        })
        .then();
    }, 1000);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    const { error } = await supabase.from("messages").insert({
      room_id: roomId,
      sender_id: userId,
      content: newMessage,
      is_private: false,
    });

    if (error) {
      toast({
        title: "Error sending message",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setNewMessage("");
      supabase
        .from("typing_indicators")
        .upsert({
          room_id: roomId,
          user_id: userId,
          is_typing: false,
        })
        .then();
    }
  };

  return (
    <Card className="flex flex-col h-full border-border bg-card/50 backdrop-blur-xl rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-border flex items-center gap-3 bg-gradient-to-r from-primary/5 to-accent/5">
        <Hash className="h-5 w-5 text-primary" />
        <h2 className="text-xl font-display font-bold text-foreground">{roomName}</h2>
        <Badge variant="secondary" className="text-xs rounded-full">
          {messages.length} messages
        </Badge>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          {messages.map((message, index) => (
            <div
              key={message.id}
              className={`flex gap-3 animate-fade-in ${
                message.sender_id === userId ? "flex-row-reverse" : ""
              }`}
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <Avatar className="h-10 w-10 ring-2 ring-background">
                <AvatarFallback className="bg-gradient-to-br from-primary to-accent text-primary-foreground text-sm font-semibold">
                  {message.profiles.username.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div
                className={`flex flex-col ${
                  message.sender_id === userId ? "items-end" : "items-start"
                } max-w-[70%]`}
              >
                <div className="flex items-center gap-2 mb-1 px-1">
                  <span className="text-sm font-semibold text-foreground">
                    {message.profiles.display_name || message.profiles.username}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(message.created_at), {
                      addSuffix: true,
                    })}
                  </span>
                  {message.is_private && (
                    <Lock className="h-3 w-3 text-amber-500" />
                  )}
                </div>
                <div
                  className={`rounded-2xl px-4 py-3 shadow-sm transition-all duration-200 hover:shadow-md ${
                    message.sender_id === userId
                      ? "bg-gradient-to-br from-primary to-accent text-primary-foreground"
                      : "bg-secondary/80 text-secondary-foreground"
                  }`}
                >
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
                </div>
              </div>
            </div>
          ))}
          <div ref={scrollRef} />
        </div>

        {typingUsers.length > 0 && (
          <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground italic animate-pulse">
            <div className="flex gap-1">
              <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0s" }} />
              <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0.2s" }} />
              <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0.4s" }} />
            </div>
            <span>
              {typingUsers.join(", ")} {typingUsers.length === 1 ? "is" : "are"} typing...
            </span>
          </div>
        )}
      </ScrollArea>

      <form onSubmit={sendMessage} className="p-4 border-t border-border bg-gradient-to-r from-muted/30 to-muted/10">
        <div className="flex gap-3">
          <Input
            value={newMessage}
            onChange={(e) => {
              setNewMessage(e.target.value);
              handleTyping();
            }}
            placeholder="Type a message..."
            className="flex-1 rounded-xl border-2 focus:border-primary transition-all duration-200 bg-background/50"
          />
          <Button 
            type="submit" 
            size="icon" 
            disabled={!newMessage.trim()}
            className="rounded-xl w-12 h-12 bg-gradient-to-br from-primary to-accent hover:opacity-90 transition-all duration-200 disabled:opacity-50"
          >
            <Send className="h-5 w-5" />
          </Button>
        </div>
      </form>
    </Card>
  );
};

export default ChatRoom;