const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');
const runMigrations = require('../src/migrations/migrate');

let adminToken = '';
let staffToken = '';
let customerOrderId = null;

beforeAll(async () => {
  // 1. Wipe the database tables clean for the test environment
  await db.query('DROP TABLE IF EXISTS audit_log CASCADE;');
  await db.query('DROP TABLE IF EXISTS orders CASCADE;');
  await db.query('DROP TABLE IF EXISTS queue_counters CASCADE;');
  await db.query('DROP TABLE IF EXISTS menu_items CASCADE;');
  await db.query('DROP TABLE IF EXISTS users CASCADE;');
  await db.query('DROP TABLE IF EXISTS schema_migrations CASCADE;');

  // 2. Re-run migrations to rebuild schema and load initial seed data
  await runMigrations();

  // 3. Log in as admin and staff to obtain JWT tokens for tests
  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@kiosk.com', password: 'admin123' });
  adminToken = adminLogin.body.token;

  const staffLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'staff@kiosk.com', password: 'staff123' });
  staffToken = staffLogin.body.token;
});

afterAll(async () => {
  // Release database connection pool to let Jest exit cleanly
  await db.pool.end();
});

describe('Smart Kiosk Integration Tests', () => {
  
  // ==========================================
  // AUTHENTICATION MODULE TESTS
  // ==========================================
  describe('Auth Module', () => {
    it('should login admin successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@kiosk.com', password: 'admin123' });
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('token');
      expect(res.body.user.role).toBe('admin');
    });

    it('should reject login with wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@kiosk.com', password: 'wrongpassword' });
      
      expect(res.status).toBe(401);
    });

    it('should register a new staff user', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Jane Doe',
          email: 'jane@kiosk.com',
          password: 'password123',
          role: 'staff'
        });
      
      expect(res.status).toBe(201);
      expect(res.body.user).toHaveProperty('id');
      expect(res.body.user.email).toBe('jane@kiosk.com');
    });
  });

  // ==========================================
  // MENU MODULE TESTS
  // ==========================================
  describe('Menu Module', () => {
    it('should get menu grouped by category', async () => {
      const res = await request(app).get('/api/menu');
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('Burgers');
      expect(res.body).toHaveProperty('Sides');
      expect(res.body).toHaveProperty('Drinks');
      expect(res.body.Burgers.length).toBeGreaterThan(0);
    });

    it('should allow admin to add a new menu item', async () => {
      const res = await request(app)
        .post('/api/menu')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Double Cheeseburger',
          description: 'Two patties and double cheese',
          price: 11.99,
          category: 'Burgers'
        });
      
      expect(res.status).toBe(201);
      expect(res.body.menuItem.name).toBe('Double Cheeseburger');
    });

    it('should prevent staff from adding menu items', async () => {
      const res = await request(app)
        .post('/api/menu')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          name: 'Forbidden Fries',
          price: 5.99,
          category: 'Sides'
        });
      
      expect(res.status).toBe(403);
    });

    it('should allow staff to toggle item availability', async () => {
      // Fetch item first to get its ID
      const menuRes = await request(app).get('/api/menu');
      const itemToToggle = menuRes.body.Burgers[0];

      const res = await request(app)
        .patch(`/api/menu/${itemToToggle.id}/availability`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ is_available: false });
      
      expect(res.status).toBe(200);
      expect(res.body.menuItem.is_available).toBe(false);
    });
  });

  // ==========================================
  // ORDERS & QUEUE MODULE TESTS
  // ==========================================
  describe('Orders and Queue Flow', () => {
    it('should place an unconfirmed order successfully', async () => {
      // Find a valid menu item
      const menuRes = await request(app).get('/api/menu');
      const friesId = menuRes.body.Sides[0].id; // Fries should be available

      const res = await request(app)
        .post('/api/orders')
        .send({
          customer_name: 'John Doe',
          items: [
            { menu_item_id: friesId, quantity: 2 }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.order.status).toBe('unconfirmed');
      expect(res.body.order.total_amount).toBeGreaterThan(0);
      customerOrderId = res.body.order.id;
    });

    it('should estimate wait time as pending confirmation for unconfirmed order', async () => {
      const res = await request(app).get(`/api/orders/${customerOrderId}`);
      
      expect(res.status).toBe(200);
      expect(res.body.waitPrediction.formatted).toBe('Pending Confirmation');
    });

    it('should confirm order, assign counter and generate queue token', async () => {
      const res = await request(app)
        .post(`/api/orders/${customerOrderId}/confirm`)
        .send();

      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe('pending');
      expect(res.body).toHaveProperty('queue_token');
      expect(res.body).toHaveProperty('counter');
      expect(res.body.counter.id).toBeDefined();
    });

    it('should retrieve confirmed order wait estimation', async () => {
      const res = await request(app).get(`/api/orders/${customerOrderId}`);
      
      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe('pending');
      expect(res.body.waitPrediction.seconds).toBeGreaterThan(0);
      expect(res.body.waitPrediction.ordersAhead).toBe(0); // First order in queue
    });

    it('should list active orders in queue status', async () => {
      const res = await request(app).get('/api/queue/status');
      
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].id).toBe(customerOrderId);
    });

    it('should show counter loads to staff', async () => {
      const res = await request(app)
        .get('/api/queue/counters')
        .set('Authorization', `Bearer ${staffToken}`);
      
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(3); // A, B, C seeded
      const activeCounters = res.body.filter(c => c.current_load > 0);
      expect(activeCounters.length).toBe(1);
    });

    it('should allow staff to update order status and log audit trail', async () => {
      const res = await request(app)
        .patch(`/api/orders/${customerOrderId}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: 'preparing' });

      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe('preparing');

      // Verify audit trail entry was logged in the DB
      const auditRes = await db.query(
        'SELECT old_status, new_status, changed_by FROM audit_log WHERE order_id = $1 ORDER BY changed_at DESC LIMIT 1',
        [customerOrderId]
      );
      expect(auditRes.rows[0].old_status).toBe('pending');
      expect(auditRes.rows[0].new_status).toBe('preparing');
      expect(auditRes.rows[0].changed_by).toBeDefined(); // staff user id
    });
  });
});
