const http = require('http');
const app = require('./app');
const socket = require('./config/socket');
const runMigrations = require('./migrations/migrate');
const { startExpiryJob } = require('./jobs/expireOrders.job');
require('dotenv').config();

const PORT = parseInt(process.env.PORT || '3000', 10);

async function startServer() {
  try {
    // 1. Run database migrations first to ensure database tables exist
    await runMigrations();

    // 2. Create HTTP Server
    const server = http.createServer(app);

    // 3. Initialize Socket.io singleton
    socket.init(server);

    // 4. Start order expiry cron job
    startExpiryJob();

    // 5. Start listening on network port
    server.listen(PORT, () => {
      console.log(`===============================================`);
      console.log(`  Smart Kiosk API listening on port ${PORT}`);
      console.log(`  Environment: ${process.env.NODE_ENV || 'production'}`);
      console.log(`===============================================`);
    });
  } catch (err) {
    console.error('Fatal error starting server:', err);
    process.exit(1);
  }
}

startServer();
