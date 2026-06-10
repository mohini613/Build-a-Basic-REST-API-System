const db = require('../../config/db');
const { assignCounterAndToken, syncCounterLoads } = require('../../utils/tokenAssigner');
const { getEstimatedWaitTime } = require('../../utils/waitTime');
const socketConfig = require('../../config/socket');
require('dotenv').config();

const ORDER_EXPIRY_MINUTES = parseInt(process.env.ORDER_EXPIRY_MINUTES || '5', 10);

async function placeOrder({ items, customer_name }) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // 1. Verify items exist, are available, and calculate total amount dynamically
    let totalAmount = 0;
    const validatedItems = [];

    for (const item of items) {
      const menuQuery = 'SELECT id, name, price, is_available FROM menu_items WHERE id = $1';
      const { rows } = await client.query(menuQuery, [item.menu_item_id]);

      if (rows.length === 0) {
        const err = new Error(`Menu item with ID ${item.menu_item_id} not found.`);
        err.status = 404;
        throw err;
      }

      const menuItem = rows[0];
      if (!menuItem.is_available) {
        const err = new Error(`Menu item "${menuItem.name}" is currently unavailable.`);
        err.status = 400;
        throw err;
      }

      const price = parseFloat(menuItem.price);
      const subtotal = price * item.quantity;
      totalAmount += subtotal;

      validatedItems.push({
        menu_item_id: menuItem.id,
        name: menuItem.name,
        quantity: item.quantity,
        price: price,
        subtotal: subtotal
      });
    }

    // 2. Set expiration timestamp
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + ORDER_EXPIRY_MINUTES);

    // 3. Insert order
    const insertOrderQuery = `
      INSERT INTO orders (items, total_amount, status, customer_name, expires_at)
      VALUES ($1, $2, 'unconfirmed', $3, $4)
      RETURNING id, items, total_amount, status, customer_name, expires_at, created_at
    `;
    const { rows: orderRows } = await client.query(insertOrderQuery, [
      JSON.stringify(validatedItems),
      totalAmount,
      customer_name,
      expiresAt
    ]);
    const order = orderRows[0];
    order.total_amount = parseFloat(order.total_amount);

    // 4. Log initial state in audit_log
    const auditQuery = `
      INSERT INTO audit_log (order_id, old_status, new_status)
      VALUES ($1, NULL, 'unconfirmed')
    `;
    await client.query(auditQuery, [order.id]);

    await client.query('COMMIT');
    
    // Note: Since it is unconfirmed, we do not emit queue updates yet.
    return order;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function confirmOrder(id) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // 1. Fetch order details
    const orderQuery = 'SELECT id, status, expires_at FROM orders WHERE id = $1 FOR UPDATE';
    const { rows: orderRows } = await client.query(orderQuery, [id]);

    if (orderRows.length === 0) {
      const err = new Error('Order not found.');
      err.status = 404;
      throw err;
    }

    const order = orderRows[0];

    if (order.status !== 'unconfirmed') {
      const err = new Error(`Order cannot be confirmed because it is in '${order.status}' status.`);
      err.status = 400;
      throw err;
    }

    if (new Date(order.expires_at) <= new Date()) {
      // Force change status to cancelled if expired during confirmation request
      const updateExpiredQuery = `
        UPDATE orders 
        SET status = 'cancelled', expires_at = NULL 
        WHERE id = $1 
        RETURNING *
      `;
      const { rows: expiredRows } = await client.query(updateExpiredQuery, [id]);
      await client.query(`
        INSERT INTO audit_log (order_id, old_status, new_status)
        VALUES ($1, 'unconfirmed', 'cancelled')
      `);
      await client.query('COMMIT');
      
      const err = new Error('Order has expired and cannot be confirmed.');
      err.status = 400;
      throw err;
    }

    // 2. Perform least-busy counter assignment and token generation
    const result = await assignCounterAndToken(id, client);

    // 3. Log confirmation in audit log
    await client.query(`
      INSERT INTO audit_log (order_id, old_status, new_status)
      VALUES ($1, 'unconfirmed', 'pending')
    `, [id]);

    await client.query('COMMIT');

    const confirmedOrder = result.order;
    confirmedOrder.total_amount = parseFloat(confirmedOrder.total_amount);

    // Emit live updates to queue and counters
    socketConfig.emitQueueUpdate({ event: 'order:confirmed', order: confirmedOrder });
    socketConfig.emitCounterUpdate({ event: 'counter:load_changed', counterId: result.counterId });

    return {
      message: 'Order confirmed successfully.',
      order: confirmedOrder,
      counter: {
        id: result.counterId,
        name: result.counterName
      },
      queue_token: result.queueToken
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getOrder(id) {
  const orderQuery = `
    SELECT o.id, o.items, o.total_amount, o.status, o.queue_token, o.counter_id, 
           qc.name AS counter_name, o.customer_name, o.expires_at, o.created_at
    FROM orders o
    LEFT JOIN queue_counters qc ON o.counter_id = qc.id
    WHERE o.id = $1
  `;
  const { rows } = await db.query(orderQuery, [id]);
  if (rows.length === 0) {
    const err = new Error('Order not found.');
    err.status = 404;
    throw err;
  }

  const order = rows[0];
  order.total_amount = parseFloat(order.total_amount);

  // Get dynamic wait time estimation
  const waitPrediction = await getEstimatedWaitTime(id);

  return {
    order,
    waitPrediction
  };
}

async function updateStatus(id, newStatus, userId) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // 1. Fetch current order details
    const orderQuery = 'SELECT id, status, counter_id, total_amount FROM orders WHERE id = $1 FOR UPDATE';
    const { rows: orderRows } = await client.query(orderQuery, [id]);

    if (orderRows.length === 0) {
      const err = new Error('Order not found.');
      err.status = 404;
      throw err;
    }

    const order = orderRows[0];
    const oldStatus = order.status;

    if (oldStatus === newStatus) {
      await client.query('COMMIT');
      order.total_amount = parseFloat(order.total_amount);
      return order;
    }

    // Final state transitions checks
    if (oldStatus === 'completed' || oldStatus === 'cancelled') {
      const err = new Error(`Cannot change status of a completed or cancelled order.`);
      err.status = 400;
      throw err;
    }

    // Staff cannot transition from unconfirmed directly to preparing/completed (must be confirmed first)
    if (oldStatus === 'unconfirmed' && newStatus !== 'cancelled' && newStatus !== 'pending') {
      const err = new Error(`Order must be confirmed (pending) before progressing.`);
      err.status = 400;
      throw err;
    }

    // 2. Update order status
    const updateQuery = `
      UPDATE orders 
      SET status = $1, expires_at = NULL 
      WHERE id = $2 
      RETURNING *
    `;
    const { rows: updatedRows } = await client.query(updateQuery, [newStatus, id]);
    const updatedOrder = updatedRows[0];
    updatedOrder.total_amount = parseFloat(updatedOrder.total_amount);

    // 3. Log change in audit_log
    const auditQuery = `
      INSERT INTO audit_log (order_id, changed_by, old_status, new_status)
      VALUES ($1, $2, $3, $4)
    `;
    await client.query(auditQuery, [id, userId, oldStatus, newStatus]);

    // 4. Sync queue counter loads
    await syncCounterLoads(client);

    await client.query('COMMIT');

    // Emit live events
    socketConfig.emitQueueUpdate({ event: 'order:status_updated', order: updatedOrder });
    if (order.counter_id) {
      socketConfig.emitCounterUpdate({ event: 'counter:load_changed', counterId: order.counter_id });
    }

    return updatedOrder;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function cancelOrder(id) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // Fetch order details
    const orderQuery = 'SELECT id, status, counter_id, total_amount FROM orders WHERE id = $1 FOR UPDATE';
    const { rows: orderRows } = await client.query(orderQuery, [id]);

    if (orderRows.length === 0) {
      const err = new Error('Order not found.');
      err.status = 404;
      throw err;
    }

    const order = orderRows[0];
    const oldStatus = order.status;

    // Customer can only cancel unconfirmed or pending orders
    if (oldStatus === 'preparing' || oldStatus === 'completed' || oldStatus === 'cancelled') {
      const err = new Error(`Order cannot be cancelled because it is currently in '${oldStatus}' status.`);
      err.status = 400;
      throw err;
    }

    // Cancel order
    const cancelQuery = `
      UPDATE orders 
      SET status = 'cancelled', expires_at = NULL 
      WHERE id = $1 
      RETURNING *
    `;
    const { rows: cancelledRows } = await client.query(cancelQuery, [id]);
    const cancelledOrder = cancelledRows[0];
    cancelledOrder.total_amount = parseFloat(cancelledOrder.total_amount);

    // Audit log
    await client.query(`
      INSERT INTO audit_log (order_id, changed_by, old_status, new_status)
      VALUES ($1, NULL, $2, 'cancelled')
    `, [id, oldStatus]);

    // Sync counter loads
    await syncCounterLoads(client);

    await client.query('COMMIT');

    // Emit live events
    socketConfig.emitQueueUpdate({ event: 'order:cancelled', order: cancelledOrder });
    if (order.counter_id) {
      socketConfig.emitCounterUpdate({ event: 'counter:load_changed', counterId: order.counter_id });
    }

    return cancelledOrder;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  placeOrder,
  confirmOrder,
  getOrder,
  updateStatus,
  cancelOrder
};
