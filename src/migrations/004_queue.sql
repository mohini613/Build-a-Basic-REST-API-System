CREATE TABLE IF NOT EXISTS queue_counters (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT TRUE,
  current_load INTEGER DEFAULT 0
);

-- Seed initial counters
INSERT INTO queue_counters (name, is_active, current_load)
VALUES 
  ('Counter A', TRUE, 0),
  ('Counter B', TRUE, 0),
  ('Counter C', TRUE, 0)
ON CONFLICT (name) DO NOTHING;

-- Link orders to counters using a foreign key constraint
ALTER TABLE orders 
  ADD CONSTRAINT fk_orders_counter 
  FOREIGN KEY (counter_id) 
  REFERENCES queue_counters(id) 
  ON DELETE SET NULL;
