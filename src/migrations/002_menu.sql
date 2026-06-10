CREATE TABLE IF NOT EXISTS menu_items (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  price NUMERIC(10, 2) NOT NULL,
  category VARCHAR(50) NOT NULL,
  is_available BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index for category-based filtering
CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items(category);

-- Seed initial menu items
INSERT INTO menu_items (name, description, price, category, is_available)
VALUES 
  ('Classic Burger', '100% Angus beef patty, lettuce, tomato, house sauce', 8.99, 'Burgers', TRUE),
  ('Cheese Burger', 'Angus beef patty, cheddar cheese, pickles, mustard', 9.49, 'Burgers', TRUE),
  ('Crispy Chicken Sandwich', 'Crispy chicken breast, mayo, pickles on brioche bun', 8.49, 'Burgers', TRUE),
  ('French Fries', 'Golden, salted shoestring potatoes', 3.49, 'Sides', TRUE),
  ('Onion Rings', 'Crispy beer-battered onion rings', 4.29, 'Sides', TRUE),
  ('Caesar Salad', 'Romaine lettuce, croutons, parmesan, Caesar dressing', 7.99, 'Salads', TRUE),
  ('Coca Cola', 'Chilled fountain drink (Regular)', 1.99, 'Drinks', TRUE),
  ('Sprite', 'Chilled fountain drink (Regular)', 1.99, 'Drinks', TRUE),
  ('Iced Tea', 'Sweetened black tea with lemon', 2.29, 'Drinks', TRUE)
ON CONFLICT (name) DO NOTHING;
