const { Server } = require('socket.io');

let io = null;

module.exports = {
  init: (httpServer) => {
    io = new Server(httpServer, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PATCH', 'DELETE']
      }
    });

    io.on('connection', (socket) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`Socket client connected: ${socket.id}`);
      }

      socket.on('disconnect', () => {
        if (process.env.NODE_ENV === 'development') {
          console.log(`Socket client disconnected: ${socket.id}`);
        }
      });
    });

    return io;
  },
  getIo: () => {
    if (!io) {
      throw new Error('Socket.io has not been initialized. Call init(server) first.');
    }
    return io;
  },
  emitQueueUpdate: (data) => {
    if (io) {
      io.emit('queue:updated', data);
    }
  },
  emitCounterUpdate: (data) => {
    if (io) {
      io.emit('counter:load_updated', data);
    }
  }
};
