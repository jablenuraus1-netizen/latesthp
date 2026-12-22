import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';

let io: SocketServer | null = null;

export const initSocket = (httpServer: HttpServer) => {
  io = new SocketServer(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL
        ? [process.env.CLIENT_URL, 'http://localhost:3000', 'http://localhost:5173']
        : true,
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.on('join:role', (role: string) => socket.join(`role:${role}`));
    socket.on('join:user', (userId: string) => socket.join(`user:${userId}`));
  });
  return io;
};

export const emitEvent = (event: string, payload: unknown, room?: string) => {
  if (!io) return;
  if (room) io.to(room).emit(event, payload);
  else io.emit(event, payload);
};
