const db = require('../../config/db');

async function getMenuItemsGrouped() {
  const queryText = `
    SELECT id, name, description, price, category, is_available 
    FROM menu_items 
    ORDER BY category, name
  `;
  const { rows } = await db.query(queryText);

  // Group items by category
  const grouped = {};
  for (const item of rows) {
    const cat = item.category;
    if (!grouped[cat]) {
      grouped[cat] = [];
    }
    grouped[cat].push({
      id: item.id,
      name: item.name,
      description: item.description,
      price: parseFloat(item.price),
      is_available: item.is_available
    });
  }

  return grouped;
}

async function addMenuItem({ name, description, price, category, is_available = true }) {
  // Check if item already exists
  const checkQuery = 'SELECT id FROM menu_items WHERE name = $1';
  const { rows: existingRows } = await db.query(checkQuery, [name]);
  if (existingRows.length > 0) {
    const err = new Error('Menu item with this name already exists.');
    err.status = 400;
    throw err;
  }

  const queryText = `
    INSERT INTO menu_items (name, description, price, category, is_available)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, name, description, price, category, is_available, created_at
  `;
  const { rows } = await db.query(queryText, [name, description, price, category, is_available]);
  
  // Format numeric price
  if (rows[0]) {
    rows[0].price = parseFloat(rows[0].price);
  }
  return rows[0];
}

async function updateAvailability(id, isAvailable) {
  const queryText = `
    UPDATE menu_items 
    SET is_available = $1 
    WHERE id = $2 
    RETURNING id, name, description, price, category, is_available
  `;
  const { rows } = await db.query(queryText, [isAvailable, id]);
  
  if (rows.length === 0) {
    const err = new Error('Menu item not found.');
    err.status = 404;
    throw err;
  }

  rows[0].price = parseFloat(rows[0].price);
  return rows[0];
}

module.exports = {
  getMenuItemsGrouped,
  addMenuItem,
  updateAvailability
};
