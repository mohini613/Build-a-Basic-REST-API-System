const cron = require('node-cron');
const db = require('../config/db');
const socketConfig = require('../config/socket');

function startExpiryJob() {
  // Cron schedule: Runs every minute
  cron.schedule('* * * * *', async () => {
    if (process.env.NODE_ENV === 'development') {
      console.log('Running order expiry cron check...');
    }

    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      // Select unconfirmed orders that have passed their expires_at time
      const selectQuery = `
        SELECT id 
        FROM orders 
        WHERE status = 'unconfirmed' AND expires_at <= NOW()
        FOR UPDATE
      `;
      const { rows: expiredOrders } = await client.query(selectQuery);

      if (expiredOrders.length > 0) {
        const expiredIds = expiredOrders.map(o => o.id);
        
        console.log(`Cron: Auto-cancelling ${expiredIds.length} expired unconfirmed orders.`);

        const updateQuery = `
          UPDATE orders
          SET status = 'cancelled', expires_at = NULL
          WHERE id = ANY($1)
          RETURNING id, items, total_amount, status, customer_name, created_at
        `;
        const { rows: updatedOrders } = await client.query(updateQuery, [expiredIds]);

        for (const order of updatedOrders) {
          // Log to audit log
          await client.query(`
            INSERT INTO audit_log (order_id, changed_by, old_status, new_status)
            VALUES ($1, NULL, 'unconfirmed', 'cancelled')
          `, [order.id]);

          order.total_amount = parseFloat(order.total_amount);

          // Notify socket subscribers
          socketConfig.emitQueueUpdate({ event: 'order:auto_cancelled', order });
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Error running order expiry cron job:', err);
    } finally {
      client.release();
    }
  });

  console.log('Order expiry background cron job initialized.');
}

module.exports = {
  startExpiryJob
};
