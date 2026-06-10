const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle database client:', err);
});

module.exports = {
  pool,
  query: (text, params) => {
    if (process.env.NODE_ENV === 'development') {
      console.log('Executing query:', { text, params });
    }
    return pool.query(text, params);
  },
  getClient: async () => {
    const client = await pool.connect();
    return client;
  }
};
