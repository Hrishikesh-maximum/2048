import mysql from 'mysql2/promise';
import type { Pool, PoolOptions } from 'mysql2/promise';

export class DatabaseNotConfiguredError extends Error {
  constructor(message = 'MySQL database environment variables are not configured.') {
    super(message);
    this.name = 'DatabaseNotConfiguredError';
  }
}

interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl: boolean;
}

function getDbConfig(): DbConfig {
  const host = process.env.DB_HOST?.trim();
  const user = process.env.DB_USER?.trim();
  const password = process.env.DB_PASSWORD;
  const database = (process.env.DB_NAME || 'game2048').trim();
  const port = Number.parseInt(process.env.DB_PORT || '3306', 10);
  const ssl = process.env.DB_SSL === 'true';

  if (!host || !user || password === undefined) {
    throw new DatabaseNotConfiguredError();
  }

  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error('Invalid DB_NAME format.');
  }

  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 3306,
    user,
    password,
    database,
    ssl,
  };
}

const globalForDb = globalThis as typeof globalThis & {
  __game2048Pool?: Pool;
  __game2048SchemaReady?: Promise<void>;
};

async function initializeDatabaseAndTables(config: DbConfig): Promise<void> {
  // First connect without specifying database so we can create it if missing (local MySQL)
  const bootstrapConn = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    connectTimeout: 5000,
  });

  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(`USE \`${config.database}\``);

    await bootstrapConn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(254) NOT NULL UNIQUE,
        display_name VARCHAR(80) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await bootstrapConn.query(`
      CREATE TABLE IF NOT EXISTS highscores (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        grid_size TINYINT UNSIGNED NOT NULL,
        best_score INT UNSIGNED NOT NULL DEFAULT 0,
        biggest_tile INT UNSIGNED NOT NULL DEFAULT 2,
        moves INT UNSIGNED NOT NULL DEFAULT 0,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_grid (user_id, grid_size),
        INDEX idx_grid_score (grid_size, best_score DESC),
        CONSTRAINT fk_highscores_user
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } finally {
    await bootstrapConn.end();
  }
}

export async function getPool(): Promise<Pool> {
  const config = getDbConfig();

  if (!globalForDb.__game2048SchemaReady) {
    globalForDb.__game2048SchemaReady = initializeDatabaseAndTables(config).catch((err) => {
      globalForDb.__game2048SchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.__game2048SchemaReady;

  if (!globalForDb.__game2048Pool) {
    const poolOptions: PoolOptions = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      connectTimeout: 5000,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    };
    globalForDb.__game2048Pool = mysql.createPool(poolOptions);
  }

  return globalForDb.__game2048Pool;
}
