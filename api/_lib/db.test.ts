// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

describe('Database Bootstrap & TiDB Serverless Migration Safety', () => {
  it('runs a single combined metadata query when tables and columns exist, migrates missing columns with single-op ALTER DDLs, and skips cleanly when DB_AUTO_MIGRATE=false', async () => {
    const prevHost = process.env.DB_HOST;
    const prevUser = process.env.DB_USER;
    const prevPass = process.env.DB_PASSWORD;
    const prevName = process.env.DB_NAME;
    const prevAuto = process.env.DB_AUTO_MIGRATE;
    const globalForDb = globalThis as {
      __game2048Pool?: unknown;
      __game2048SchemaReady?: Promise<void>;
      __game2048SchemaVersion?: number;
    };

    try {
      process.env.DB_HOST = 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com';
      process.env.DB_USER = 'tester';
      process.env.DB_PASSWORD = 'pw';
      process.env.DB_NAME = 'game2048';
      delete process.env.DB_AUTO_MIGRATE;

      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;

      const ddls: string[] = [];
      let metadataQueries = 0;
      let poolEndCalls = 0;
      let hasGoogleSubCol = false;
      let hasGoogleSubIdx = false;
      let hasPasswordHashCol = false;

      vi.resetModules();
      vi.doMock('mysql2/promise', () => ({
        default: {
          createPool: () => ({
            async end() {
              poolEndCalls += 1;
            },
            async query(sql: string) {
              const clean = sql.replace(/\s+/g, ' ').trim();
              if (clean.includes('information_schema.tables')) {
                metadataQueries += 1;
                return [
                  [
                    {
                      table_count: 7,
                      google_sub_col: hasGoogleSubCol ? 1 : 0,
                      google_sub_idx: hasGoogleSubIdx ? 1 : 0,
                      password_hash_col: hasPasswordHashCol ? 1 : 0,
                    },
                  ],
                ];
              }
              if (clean.startsWith('ALTER TABLE users')) {
                ddls.push(clean);
                if (clean.includes('ADD COLUMN google_sub')) {
                  if (clean.includes('ADD UNIQUE')) {
                    throw new Error('Unsupported multi schema change');
                  }
                  hasGoogleSubCol = true;
                }
                if (clean.includes('ADD UNIQUE KEY')) {
                  hasGoogleSubIdx = true;
                }
                if (clean.includes('ADD COLUMN password_hash')) {
                  hasPasswordHashCol = true;
                }
                return [{}];
              }
              return [[]];
            },
          }),
        },
      }));

      const { getPool, closePool } = await import('./db');
      await getPool();

      // Single metadata query instead of 4 sequential WAN checks
      expect(metadataQueries).toBe(1);
      expect(ddls).toEqual([
        'ALTER TABLE users ADD COLUMN google_sub VARCHAR(255) NULL',
        'ALTER TABLE users ADD UNIQUE KEY uq_users_google_sub (google_sub)',
        'ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL',
      ]);

      // Already-migrated cold start performs strictly 1 metadata query and zero DDLs
      ddls.length = 0;
      metadataQueries = 0;
      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;
      await getPool();
      expect(metadataQueries).toBe(1);
      expect(ddls).toHaveLength(0);

      // DB_AUTO_MIGRATE=false performs zero metadata queries on cold start
      metadataQueries = 0;
      process.env.DB_AUTO_MIGRATE = 'false';
      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;
      await getPool();
      expect(metadataQueries).toBe(0);

      await closePool();
      expect(poolEndCalls).toBe(1);
      expect(globalForDb.__game2048Pool).toBeUndefined();
    } finally {
      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;
      if (prevHost === undefined) delete process.env.DB_HOST;
      else process.env.DB_HOST = prevHost;
      if (prevUser === undefined) delete process.env.DB_USER;
      else process.env.DB_USER = prevUser;
      if (prevPass === undefined) delete process.env.DB_PASSWORD;
      else process.env.DB_PASSWORD = prevPass;
      if (prevName === undefined) delete process.env.DB_NAME;
      else process.env.DB_NAME = prevName;
      if (prevAuto === undefined) delete process.env.DB_AUTO_MIGRATE;
      else process.env.DB_AUTO_MIGRATE = prevAuto;
      vi.doUnmock('mysql2/promise');
      vi.resetModules();
    }
  });
});
