'use client';

import { useEffect, useRef, useCallback } from 'react';
import { getSocket, disconnectSocket } from '@/lib/socket';
import { useChatStore } from '@/stores/chat.store';
import { useAuthStore } from '@/stores/auth.store';

export function useSocket() {
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);
  const { user } = useAuthStore();
  const { addMessage, updateConversation, addConversation } = useChatStore();

  useEffect(() => {
    if (!user?.id || !user?.tenant?.id) return;

    const socket = getSocket(user.tenant.id, user.id);
    socketRef.current = socket;

    socket.on('new-message', (message: any) => {
      addMessage(message);
    });

    socket.on('conversation-updated', (conversation: any) => {
      updateConversation(conversation.id, conversation);
    });

    socket.on('new-conversation', (conversation: any) => {
      addConversation(conversation);
    });

    socket.on('typing', (data: { conversationId: string; isTyping: boolean }) => {
      useChatStore.getState().setIsTyping(data.isTyping);
    });

    return () => {
      socket.off('new-message');
      socket.off('conversation-updated');
      socket.off('new-conversation');
      socket.off('typing');
    };
  }, [user?.id, user?.tenant?.id, addMessage, updateConversation, addConversation]);

  useEffect(() => {
    return () => {
      disconnectSocket();
    };
  }, []);

  const sendMessage = useCallback((conversationId: string, content: string) => {
    if (socketRef.current) {
      socketRef.current.emit('send-message', { conversationId, content });
    }
  }, []);

  const joinConversation = useCallback((conversationId: string) => {
    if (socketRef.current) {
      socketRef.current.emit('join-conversation', { conversationId });
    }
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    if (socketRef.current) {
      socketRef.current.emit('leave-conversation', { conversationId });
    }
  }, []);

  return { sendMessage, joinConversation, leaveConversation };
}
