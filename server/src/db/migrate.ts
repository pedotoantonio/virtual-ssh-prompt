/**
 * Database Migration Script
 * Run with: npm run db:migrate
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, closePool } from './connection.js';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function migrate(): Promise<void> {
  console.log('[Migration] Starting database migration...');

  try {
    // Read schema file
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf-8');

    // Execute schema
    await pool.query(schema);

    console.log('[Migration] Schema applied successfully!');
    console.log('[Migration] Tables created:');
    console.log('  - users');
    console.log('  - servers');
    console.log('  - server_credentials');
    console.log('  - user_server_access');
    console.log('  - snippets');
    console.log('  - sessions');
    console.log('  - audit_commands');

  } catch (error) {
    console.error('[Migration] Error applying schema:', error);
    process.exit(1);
  } finally {
    await closePool();
  }
}

migrate();
