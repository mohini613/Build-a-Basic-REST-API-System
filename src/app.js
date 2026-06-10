const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');

// Import routes
const authRoutes = require('./modules/auth/auth.routes');
const menuRoutes = require('./modules/menu/menu.routes');
const ordersRoutes = require('./modules/orders/orders.routes');
const queueRoutes = require('./modules/queue/queue.routes');

const app = express();

// Enable CORS and JSON body parser
app.use(cors());
app.use(express.json());

// Custom request logging in development
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'development') {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  }
  next();
});

// Map endpoints
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/queue', queueRoutes);

// Global Error Handler
app.use(errorHandler);

module.exports = app;
