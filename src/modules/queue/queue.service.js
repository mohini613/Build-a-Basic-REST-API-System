const db = require('../../config/db');

async function getActiveQueue() {
  const queryText = `
    SELECT 
      o.id, 
      o.items, 
      o.total_amount, 
      o.status, 
      o.queue_token, 
      o.counter_id, 
      qc.name AS counter_name,
      o.customer_name, 
      o.created_at
    FROM orders o
    LEFT JOIN queue_counters qc ON o.counter_id = qc.id
    WHERE o.status IN ('pending', 'preparing')
    ORDER BY o.created_at ASC;
  `;
  const { rows } = await db.query(queryText);
  
  return rows.map(order => ({
    ...order,
    total_amount: parseFloat(order.total_amount)
  }));
}

async function getCountersOverview() {
  const queryText = `
    SELECT id, name, is_active, current_load 
    FROM queue_counters 
    ORDER BY name
  `;
  const { rows } = await db.query(queryText);
  return rows;
}

module.exports = {
  getActiveQueue,
  getCountersOverview
};
