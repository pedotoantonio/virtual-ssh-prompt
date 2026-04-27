/**
 * Database Seed Script
 * Creates initial admin user
 * Run with: npm run db:seed
 */

import bcrypt from 'bcrypt';
import { query, closePool } from './connection.js';
import dotenv from 'dotenv';

dotenv.config();

const SALT_ROUNDS = 12;

async function seed(): Promise<void> {
  console.log('[Seed] Starting database seeding...');

  try {
    // Check if admin already exists
    const existingAdmin = await query(
      'SELECT id FROM users WHERE email = $1',
      ['admin@localhost']
    );

    if (existingAdmin.rows.length > 0) {
      console.log('[Seed] Admin user already exists, skipping...');
    } else {
      // Create admin user
      const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'admin123!';
      const passwordHash = await bcrypt.hash(defaultPassword, SALT_ROUNDS);

      await query(
        `INSERT INTO users (email, password_hash, role)
         VALUES ($1, $2, $3)`,
        ['admin@localhost', passwordHash, 'admin']
      );

      console.log('[Seed] Admin user created successfully!');
      console.log('  Email: admin@localhost');
      console.log(`  Password: ${defaultPassword}`);
      console.log('  Role: admin');
      console.log('');
      console.log('  ⚠️  IMPORTANT: Change the default password after first login!');
    }

    // Create some example snippets
    const snippetsExist = await query('SELECT COUNT(*) FROM snippets');
    if (parseInt(snippetsExist.rows[0].count) === 0) {
      const adminUser = await query('SELECT id FROM users WHERE role = $1 LIMIT 1', ['admin']);
      const adminId = adminUser.rows[0]?.id;

      if (adminId) {
        const defaultSnippets = [
          { name: 'System Info', command: 'uname -a && cat /etc/os-release', scope: 'global' },
          { name: 'Disk Usage', command: 'df -h', scope: 'global' },
          { name: 'Memory Info', command: 'free -h', scope: 'global' },
          { name: 'Process List', command: 'ps aux --sort=-%mem | head -20', scope: 'global' },
          { name: 'Network Interfaces', command: 'ip addr show', scope: 'global' },
          { name: 'Last Logins', command: 'last -10', scope: 'global' },
          { name: 'Docker Status', command: 'docker ps -a', scope: 'global' },
          { name: 'Systemd Services', command: 'systemctl list-units --type=service --state=running', scope: 'global' },
          { name: 'Current User', command: 'whoami && id', scope: 'global' },
          { name: 'Date & Uptime', command: 'date && uptime', scope: 'global' },
        ];

        for (const snippet of defaultSnippets) {
          await query(
            `INSERT INTO snippets (name, command_template, scope, created_by)
             VALUES ($1, $2, $3, $4)`,
            [snippet.name, snippet.command, snippet.scope, adminId]
          );
        }

        console.log('[Seed] Default snippets created!');
      }
    }

    console.log('[Seed] Seeding completed successfully!');

  } catch (error) {
    console.error('[Seed] Error during seeding:', error);
    process.exit(1);
  } finally {
    await closePool();
  }
}

seed();
