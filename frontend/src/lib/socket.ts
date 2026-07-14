import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function getSocket(tenantId: string, userId: string): Socket {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3005', {
      namespace: '/chat',
      query: { tenantId, userId },
      autoConnect: true,
    });
  }
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
