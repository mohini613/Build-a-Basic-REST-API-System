const db = require('../config/db');

/**
 * Syncs the current_load column in queue_counters with the actual count of pending/preparing orders.
 * Should be run within the same transaction client if possible.
 */
async function syncCounterLoads(client = db) {
  const queryText = `
    UPDATE queue_counters qc
    SET current_load = (
      SELECT COUNT(*) 
      FROM orders o 
      WHERE o.counter_id = qc.id 
        AND o.status IN ('pending', 'preparing')
    );
  `;
  await client.query(queryText);
}

/**
 * Automatically assigns an order to the least-busy active counter,
 * generates a sequential queue token, and updates counter loads.
 * Must run inside a transaction to prevent race conditions.
 */
async function assignCounterAndToken(orderId, client) {
  // 1. Find the least-busy active counter using FOR UPDATE for locking
  const counterQuery = `
    SELECT id, name, is_active, current_load
    FROM queue_counters
    WHERE is_active = TRUE
    ORDER BY current_load ASC, id ASC
    FOR UPDATE;
  `;
  
  const { rows: counters } = await client.query(counterQuery);
  if (counters.length === 0) {
    throw new Error('No active counters available to process orders.');
  }

  const chosenCounter = counters[0];
  const counterId = chosenCounter.id;
  const counterName = chosenCounter.name;

  // 2. Count total orders ever assigned to this counter to generate sequential token number
  const countQuery = `
    SELECT COUNT(*) AS total 
    FROM orders 
    WHERE counter_id = $1
  `;
  const { rows: countRows } = await client.query(countQuery, [counterId]);
  const totalOrders = parseInt(countRows[0].total, 10);

  // Generate token prefix and number (e.g., A-101, B-102)
  const prefix = counterName.replace('Counter ', '').trim().toUpperCase().slice(0, 1) || 'Q';
  const tokenNumber = 100 + totalOrders + 1;
  const queueToken = `${prefix}-${tokenNumber}`;

  // 3. Update the order with counter_id, queue_token, status = 'pending', and expires_at = NULL
  const updateOrderQuery = `
    UPDATE orders
    SET 
      counter_id = $1,
      queue_token = $2,
      status = 'pending',
      expires_at = NULL
    WHERE id = $3
    RETURNING *
  `;
  const { rows: orderRows } = await client.query(updateOrderQuery, [counterId, queueToken, orderId]);
  const updatedOrder = orderRows[0];

  // 4. Sync the counter loads in the database
  await syncCounterLoads(client);

  return {
    order: updatedOrder,
    counterId,
    counterName,
    queueToken
  };
}

module.exports = {
  assignCounterAndToken,
  syncCounterLoads
};
