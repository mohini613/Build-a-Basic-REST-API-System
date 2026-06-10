const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../config/db');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_kiosk_key_123!';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

async function register({ name, email, password, role }) {
  // Check if user already exists
  const existingUserQuery = 'SELECT id FROM users WHERE email = $1';
  const { rows: existingRows } = await db.query(existingUserQuery, [email]);
  if (existingRows.length > 0) {
    const err = new Error('Email is already registered.');
    err.status = 400;
    throw err;
  }

  // Hash the password
  const passwordHash = await bcrypt.hash(password, 10);

  // Insert the new user
  const insertQuery = `
    INSERT INTO users (name, email, password_hash, role)
    VALUES ($1, $2, $3, $4)
    RETURNING id, name, email, role, created_at
  `;
  const { rows } = await db.query(insertQuery, [name, email, passwordHash, role]);
  return rows[0];
}

async function login({ email, password }) {
  // Fetch user by email
  const userQuery = 'SELECT id, name, email, password_hash, role FROM users WHERE email = $1';
  const { rows } = await db.query(userQuery, [email]);
  if (rows.length === 0) {
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  const user = rows[0];

  // Verify password
  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  // Generate JWT token
  const token = jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    },
    token
  };
}

module.exports = {
  register,
  login
};
