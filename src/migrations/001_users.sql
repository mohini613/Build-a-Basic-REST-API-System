CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'staff')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index for fast user retrieval
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Seed initial users
INSERT INTO users (name, email, password_hash, role)
VALUES 
  ('System Administrator', 'admin@kiosk.com', '$2a$10$tq0KhpNi0QOTkTCI5dSztevw7/XuqmvcWxugM1q/HUn6WYNKIWg7e', 'admin'),
  ('Kiosk Staff', 'staff@kiosk.com', '$2a$10$GEqr3CXwMBZpGUKx6FZpCORa2OjPfGSGo1CI7xukZ.cNZvacpaqkG', 'staff')
ON CONFLICT (email) DO NOTHING;
