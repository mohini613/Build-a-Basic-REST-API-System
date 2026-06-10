const db = require('../config/db');

const DEFAULT_COMPLETION_TIME_SECONDS = 300; // 5 minutes default

async function getRollingAverage() {
  const queryText = `
    SELECT 
      EXTRACT(EPOCH FROM (a.changed_at - o.created_at)) AS duration_seconds
    FROM orders o
    JOIN audit_log a ON o.id = a.order_id
    WHERE o.status = 'completed' 
      AND a.new_status = 'completed'
    ORDER BY a.changed_at DESC
    LIMIT 10;
  `;
  
  try {
    const { rows } = await db.query(queryText);
    if (rows.length === 0) {
      return DEFAULT_COMPLETION_TIME_SECONDS;
    }
    
    const sum = rows.reduce((acc, row) => acc + parseFloat(row.duration_seconds), 0);
    return Math.round(sum / rows.length);
  } catch (err) {
    console.error('Error calculating rolling average wait time:', err);
    return DEFAULT_COMPLETION_TIME_SECONDS;
  }
}

async function getEstimatedWaitTime(orderId) {
  try {
    const orderQuery = `
      SELECT id, status, counter_id, created_at 
      FROM orders 
      WHERE id = $1
    `;
    const { rows: orderRows } = await db.query(orderQuery, [orderId]);
    if (orderRows.length === 0) {
      return { seconds: 0, formatted: '0 mins' };
    }
    
    const order = orderRows[0];
    
    if (order.status === 'completed' || order.status === 'cancelled') {
      return { seconds: 0, formatted: '0 mins' };
    }
    
    if (order.status === 'unconfirmed') {
      return { seconds: null, formatted: 'Pending Confirmation' };
    }
    
    const rollingAvg = await getRollingAverage();
    
    const aheadQuery = `
      SELECT COUNT(*) AS count 
      FROM orders 
      WHERE counter_id = $1 
        AND status IN ('pending', 'preparing') 
        AND created_at < $2
    `;
    const { rows: aheadRows } = await db.query(aheadQuery, [order.counter_id, order.created_at]);
    const ordersAhead = parseInt(aheadRows[0].count, 10);
    
    const estimatedSeconds = (ordersAhead + 1) * rollingAvg;
    const estimatedMinutes = Math.ceil(estimatedSeconds / 60);
    
    return {
      seconds: estimatedSeconds,
      formatted: `${estimatedMinutes} min${estimatedMinutes > 1 ? 's' : ''}`,
      rollingAverageSeconds: rollingAvg,
      ordersAhead
    };
  } catch (err) {
    console.error(`Error estimating wait time for order ${orderId}:`, err);
    return { seconds: DEFAULT_COMPLETION_TIME_SECONDS, formatted: '5 mins' };
  }
}

module.exports = {
  getRollingAverage,
  getEstimatedWaitTime
};
