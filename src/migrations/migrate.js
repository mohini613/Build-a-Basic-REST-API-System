const fs = require('fs');
const path = require('path');
const db = require('../config/db');

async function runMigrations() {
  console.log('Starting database migrations...');
  
  // Create schema_migrations tracker table
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      migration_name VARCHAR(255) UNIQUE NOT NULL,
      run_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Read SQL migration files sorted in sequential order
  const migrationsDir = __dirname;
  const files = fs.readdirSync(migrationsDir)
    .filter(file => file.endsWith('.sql'))
    .sort();

  // Fetch already executed migrations
  const { rows } = await db.query('SELECT migration_name FROM schema_migrations');
  const executedMigrations = new Set(rows.map(r => r.migration_name));

  // Run each pending migration in its own transaction
  for (const file of files) {
    if (executedMigrations.has(file)) {
      continue;
    }

    console.log(`Running migration: ${file}...`);
    const filePath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(filePath, 'utf8');

    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (migration_name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Migration completed successfully: ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`Error executing migration ${file}:`, err);
      throw err;
    } finally {
      client.release();
    }
  }
  
  console.log('Database migrations check completed.');
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Migrations finished.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migrations failed:', err);
      process.exit(1);
    });
}

module.exports = runMigrations;
