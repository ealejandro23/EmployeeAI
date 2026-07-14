'use client';

import { useQuery } from '@tanstack/react-query';
import { useChatStore } from '@/stores/chat.store';
import api from '@/lib/api';
import { useSocket } from '@/hooks/useSocket';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Search, Filter, MessageSquare, Phone, Mail, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { useState, useEffect } from 'react';

const statusColors: Record<string, string> = {
  active: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  closed: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
};

export default function ConversationsPage() {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const { conversations, setConversations, activeConversation, setActiveConversation, messages, setMessages, addMessage } = useChatStore();

  const { data: conversationsData } = useQuery({
    queryKey: ['conversations'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/conversations');
      return data?.data || data || [];
    },
  });

  const { data: messagesData } = useQuery({
    queryKey: ['messages', selectedId],
    queryFn: async () => {
      if (!selectedId) return [];
      const { data } = await api.get(`/api/v1/conversations/${selectedId}/messages`);
      return data?.data || data || [];
    },
    enabled: !!selectedId,
  });

  useSocket();

  useEffect(() => {
    if (conversationsData) setConversations(conversationsData);
  }, [conversationsData, setConversations]);

  useEffect(() => {
    if (messagesData) setMessages(messagesData);
  }, [messagesData, setMessages]);

  useEffect(() => {
    if (selectedId && conversations.length) {
      const conv = conversations.find((c) => c.id === selectedId);
      if (conv) setActiveConversation(conv);
    }
  }, [selectedId, conversations, setActiveConversation]);

  const handleSelectConversation = (id: string) => {
    setSelectedId(id);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedId) return;

    try {
      await api.post(`/api/v1/conversations/${selectedId}/messages`, { content: newMessage });
      setNewMessage('');
    } catch (err) {
      console.error('Error sending message:', err);
    }
  };

  const filteredConversations = conversations.filter((c) =>
    c.customerName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Conversaciones</h1>
        <p className="text-gray-500">Gestiona las conversaciones con tus clientes</p>
      </div>

      <div className="flex h-[calc(100vh-16rem)] rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="w-80 border-r border-gray-200 dark:border-gray-800">
          <div className="border-b border-gray-200 p-3 dark:border-gray-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar conversaciones..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2 pl-10 pr-4 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
              />
            </div>
          </div>

          <div className="overflow-y-auto">
            {filteredConversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => handleSelectConversation(conv.id)}
                className={`w-full border-b border-gray-100 p-4 text-left hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800/50 ${
                  selectedId === conv.id ? 'bg-brand-50 dark:bg-brand-900/20' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                      {conv.customerName[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{conv.customerName}</p>
                      <p className="truncate text-xs text-gray-500">{conv.lastMessage}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[conv.status] || ''}`}>
                      {conv.status}
                    </span>
                    <span className="text-xs text-gray-400">
                      {conv.lastMessageAt && formatDistanceToNow(new Date(conv.lastMessageAt), { addSuffix: true, locale: es })}
                    </span>
                  </div>
                </div>
                {conv.unreadCount > 0 && (
                  <span className="ml-13 mt-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-xs text-white">
                    {conv.unreadCount}
                  </span>
                )}
              </button>
            ))}
            {filteredConversations.length === 0 && (
              <div className="p-8 text-center text-gray-500">No se encontraron conversaciones</div>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col">
          {activeConversation ? (
            <>
              <div className="flex items-center justify-between border-b border-gray-200 px-6 py-3 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                    {activeConversation.customerName[0]}
                  </div>
                  <div>
                    <p className="font-medium">{activeConversation.customerName}</p>
                    <p className="text-xs text-gray-500">{activeConversation.channel}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeConversation.customerPhone && (
                    <Button variant="ghost" size="sm"><Phone className="h-4 w-4" /></Button>
                  )}
                  {activeConversation.customerEmail && (
                    <Button variant="ghost" size="sm"><Mail className="h-4 w-4" /></Button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                <div className="space-y-4">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.sender === 'customer' ? 'justify-start' : 'justify-end'}`}
                    >
                      <div
                        className={`max-w-xs rounded-lg px-4 py-2 ${
                          msg.sender === 'customer'
                            ? 'bg-gray-100 text-gray-900 dark:bg-gray-800'
                            : 'bg-brand-600 text-white'
                        }`}
                      >
                        <p className="text-sm">{msg.content}</p>
                        <p className="mt-1 text-xs opacity-70">
                          {formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true, locale: es })}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSendMessage} className="border-t border-gray-200 p-4 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Escribe un mensaje..."
                    className="flex-1 rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                  />
                  <Button type="submit" size="sm">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-gray-400">
              <div className="text-center">
                <MessageSquare className="mx-auto h-12 w-12" />
                <p className="mt-4 text-lg font-medium">Selecciona una conversacion</p>
                <p className="text-sm">Elige una conversacion de la lista para ver los mensajes</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
