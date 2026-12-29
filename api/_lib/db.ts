import mysql from 'mysql2/promise';
import type { Pool, PoolOptions, RowDataPacket } from 'mysql2/promise';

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
  sslRejectUnauthorized: boolean;
}

function getDbConfig(): DbConfig {
  // Support single connection string (DATABASE_URL / MYSQL_URL) used by Railway, Aiven, TiDB, etc.
  const connectionUrl = (process.env.DATABASE_URL || process.env.MYSQL_URL || '').trim();
  if (connectionUrl) {
    const parsed = new URL(connectionUrl);
    const database = parsed.pathname.replace(/^\//, '').trim() || 'game2048';
    if (!/^[a-zA-Z0-9_]+$/.test(database)) {
      throw new Error('Invalid database name in connection URL.');
    }
    const sslParam = parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('ssl');
    const ssl =
      process.env.DB_SSL === 'true' ||
      (sslParam !== null && sslParam.toLowerCase() !== 'false' && sslParam !== '0');
    const sslRejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

    return {
      host: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database,
      ssl,
      sslRejectUnauthorized,
    };
  }

  const host = process.env.DB_HOST?.trim();
  const user = process.env.DB_USER?.trim();
  const password = process.env.DB_PASSWORD;
  const database = (process.env.DB_NAME || 'game2048').trim();
  const port = Number.parseInt(process.env.DB_PORT || '3306', 10);
  const ssl = process.env.DB_SSL === 'true';
  const sslRejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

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
    sslRejectUnauthorized,
  };
}

const SCHEMA_VERSION = 7;

interface MetadataStatusRow extends RowDataPacket {
  table_count: number;
  google_sub_col?: number;
  google_sub_idx?: number;
  password_hash_col?: number;
  mode_duration_col?: number;
}

const globalForDb = globalThis as typeof globalThis & {
  __game2048Pool?: Pool;
  __game2048SchemaReady?: Promise<void>;
  __game2048SchemaVersion?: number;
};

function getConnectionSecurityOptions(config: DbConfig) {
  if (config.ssl) {
    return { ssl: { minVersion: 'TLSv1.2' as const, rejectUnauthorized: config.sslRejectUnauthorized } };
  }
  const isLoopback =
    config.host === 'localhost' || config.host === '127.0.0.1' || config.host === '::1';
  return isLoopback ? { allowPublicKeyRetrieval: true } : {};
}

async function createTables(conn: mysql.Connection): Promise<void> {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(254) NOT NULL UNIQUE,
      google_sub VARCHAR(255) NULL,
      password_hash VARCHAR(255) NULL,
      display_name VARCHAR(80) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_users_google_sub (google_sub)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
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

  await conn.query(`
    CREATE TABLE IF NOT EXISTS classic_scores (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      grid_size TINYINT UNSIGNED NOT NULL,
      best_score INT UNSIGNED NOT NULL DEFAULT 0,
      biggest_tile INT UNSIGNED NOT NULL DEFAULT 2,
      moves INT UNSIGNED NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_classic_user_grid (user_id, grid_size),
      INDEX idx_classic_grid_score (grid_size, best_score DESC),
      CONSTRAINT fk_classic_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS daily_scores (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      challenge_date VARCHAR(10) NOT NULL,
      best_score INT UNSIGNED NOT NULL DEFAULT 0,
      biggest_tile INT UNSIGNED NOT NULL DEFAULT 2,
      moves INT UNSIGNED NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_daily_user_date (user_id, challenge_date),
      INDEX idx_daily_date_score (challenge_date, best_score DESC),
      CONSTRAINT fk_daily_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS player_stats (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      grid_size TINYINT UNSIGNED NOT NULL,
      games_played INT UNSIGNED NOT NULL DEFAULT 0,
      wins_2048 INT UNSIGNED NOT NULL DEFAULT 0,
      fastest_win_seconds INT UNSIGNED NULL,
      total_score BIGINT UNSIGNED NOT NULL DEFAULT 0,
      total_moves BIGINT UNSIGNED NOT NULL DEFAULT 0,
      best_score INT UNSIGNED NOT NULL DEFAULT 0,
      biggest_tile INT UNSIGNED NOT NULL DEFAULT 2,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_stats_user_grid (user_id, grid_size),
      CONSTRAINT fk_stats_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id INT UNSIGNED NOT NULL PRIMARY KEY,
      profile_json MEDIUMTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_profiles_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS mode_scores (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      mode VARCHAR(24) NOT NULL,
      grid_size TINYINT UNSIGNED NOT NULL,
      challenge_date VARCHAR(10) NOT NULL DEFAULT '',
      best_score INT UNSIGNED NOT NULL DEFAULT 0,
      biggest_tile INT UNSIGNED NOT NULL DEFAULT 2,
      moves INT UNSIGNED NOT NULL DEFAULT 0,
      duration_seconds INT UNSIGNED NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_mode_score (user_id, mode, grid_size, challenge_date),
      INDEX idx_mode_grid_score (mode, grid_size, challenge_date, best_score DESC),
      CONSTRAINT fk_mode_scores_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function ensureGoogleSubColumn(
  executor: Pick<Pool, 'query'> | Pick<mysql.Connection, 'query'>,
  known?: {
    hasGoogleSubCol: boolean;
    hasGoogleSubIdx: boolean;
    hasPasswordHashCol: boolean;
  }
): Promise<void> {
  if (!known || !known.hasGoogleSubCol) {
    try {
      // Separate DDL statements required by TiDB Serverless (no multi-schema ALTER TABLE).
      await executor.query(`ALTER TABLE users ADD COLUMN google_sub VARCHAR(255) NULL`);
    } catch (err) {
      const mysqlErr = err as { code?: string; errno?: number };
      if (mysqlErr.code !== 'ER_DUP_FIELDNAME' && mysqlErr.errno !== 1060) {
        throw err;
      }
    }
  }

  if (!known || !known.hasGoogleSubIdx) {
    try {
      await executor.query(
        `ALTER TABLE users ADD UNIQUE KEY uq_users_google_sub (google_sub)`
      );
    } catch (err) {
      const mysqlErr = err as { code?: string; errno?: number };
      if (mysqlErr.code !== 'ER_DUP_KEYNAME' && mysqlErr.errno !== 1061) {
        throw err;
      }
    }
  }

  if (!known || !known.hasPasswordHashCol) {
    try {
      await executor.query(`ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL`);
    } catch (err) {
      const mysqlErr = err as { code?: string; errno?: number };
      if (mysqlErr.code !== 'ER_DUP_FIELDNAME' && mysqlErr.errno !== 1060) {
        throw err;
      }
    }
  }
}

async function ensureModeScoresDurationColumn(
  executor: Pick<Pool, 'query'> | Pick<mysql.Connection, 'query'>
): Promise<void> {
  try {
    await executor.query(`ALTER TABLE mode_scores ADD COLUMN duration_seconds INT UNSIGNED NULL`);
  } catch (err) {
    const mysqlErr = err as { code?: string; errno?: number };
    if (mysqlErr.code !== 'ER_DUP_FIELDNAME' && mysqlErr.errno !== 1060) {
      throw err;
    }
  }
}

async function ensureSchemaOnPool(pool: Pool, config: DbConfig): Promise<void> {
  if (process.env.DB_AUTO_MIGRATE === 'false') {
    return;
  }

  try {
    const [rows] = await pool.query<MetadataStatusRow[]>(
      `SELECT
         (SELECT COUNT(*)
          FROM information_schema.tables
          WHERE table_schema = DATABASE()
            AND table_name IN ('users', 'highscores', 'classic_scores', 'daily_scores', 'player_stats', 'user_profiles', 'mode_scores')) AS table_count,
         (SELECT COUNT(*)
          FROM information_schema.columns
          WHERE table_schema = DATABASE()
            AND LOWER(table_name) = 'users'
            AND LOWER(column_name) = 'google_sub') AS google_sub_col,
         (SELECT COUNT(*)
          FROM information_schema.statistics
          WHERE table_schema = DATABASE()
            AND LOWER(table_name) = 'users'
            AND LOWER(column_name) = 'google_sub'
            AND non_unique = 0) AS google_sub_idx,
         (SELECT COUNT(*)
          FROM information_schema.columns
          WHERE table_schema = DATABASE()
            AND LOWER(table_name) = 'users'
            AND LOWER(column_name) = 'password_hash') AS password_hash_col,
         (SELECT COUNT(*)
          FROM information_schema.columns
          WHERE table_schema = DATABASE()
            AND LOWER(table_name) = 'mode_scores'
            AND LOWER(column_name) = 'duration_seconds') AS mode_duration_col`
    );
    const meta = rows[0];
    const tableCount = Number(meta?.table_count ?? 0);
    if (tableCount >= 7) {
      const hasGoogleSubCol = Number(meta?.google_sub_col ?? 0) > 0;
      const hasGoogleSubIdx = Number(meta?.google_sub_idx ?? 0) > 0;
      const hasPasswordHashCol = Number(meta?.password_hash_col ?? 0) > 0;
      const hasModeDurationCol = Number(meta?.mode_duration_col ?? 0) > 0;
      if (hasGoogleSubCol && hasGoogleSubIdx && hasPasswordHashCol && hasModeDurationCol) {
        return;
      }
      if (!hasGoogleSubCol || !hasGoogleSubIdx || !hasPasswordHashCol) {
        await ensureGoogleSubColumn(pool, {
          hasGoogleSubCol,
          hasGoogleSubIdx,
          hasPasswordHashCol,
        });
      }
      if (!hasModeDurationCol) {
        await ensureModeScoresDurationColumn(pool);
      }
      return;
    }

    const conn = await pool.getConnection();
    try {
      await createTables(conn);
      await ensureGoogleSubColumn(conn);
      await ensureModeScoresDurationColumn(conn);
      return;
    } finally {
      conn.release();
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'ER_BAD_DB_ERROR') {
      throw err;
    }
  }

  // Database doesn't exist yet (typical on fresh local MySQL): create it, then create tables
  const bootstrapConn = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    ...getConnectionSecurityOptions(config),
    connectTimeout: 8000,
  });

  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(`USE \`${config.database}\``);
    await createTables(bootstrapConn);
    await ensureGoogleSubColumn(bootstrapConn);
  } finally {
    await bootstrapConn.end();
  }
}

export async function getPool(): Promise<Pool> {
  const config = getDbConfig();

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
      connectTimeout: 8000,
      ...getConnectionSecurityOptions(config),
    };
    globalForDb.__game2048Pool = mysql.createPool(poolOptions);
  }

  if (!globalForDb.__game2048SchemaReady || globalForDb.__game2048SchemaVersion !== SCHEMA_VERSION) {
    globalForDb.__game2048SchemaVersion = SCHEMA_VERSION;
    globalForDb.__game2048SchemaReady = ensureSchemaOnPool(globalForDb.__game2048Pool, config).catch(
      (err) => {
        globalForDb.__game2048SchemaReady = undefined;
        globalForDb.__game2048SchemaVersion = undefined;
        throw err;
      }
    );
  }
  await globalForDb.__game2048SchemaReady;

  return globalForDb.__game2048Pool;
}

export async function closePool(): Promise<void> {
  const pool = globalForDb.__game2048Pool;
  globalForDb.__game2048Pool = undefined;
  globalForDb.__game2048SchemaReady = undefined;
  globalForDb.__game2048SchemaVersion = undefined;
  if (pool) {
    await pool.end();
  }
}
