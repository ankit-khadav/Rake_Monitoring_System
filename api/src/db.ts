import { createPool, Pool } from 'mysql2/promise';
import { config } from './config.js';

let pool: Pool;

export async function connectMysql() {
  pool = createPool({
    host: config.DB_HOST,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database: config.DB_NAME,
    port: config.DB_PORT,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });

  const conn = await pool.getConnection();
  
  try {
    // Create positions table (time-series GPS data)
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS positions (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        rakeId VARCHAR(255) NOT NULL,
        lat DECIMAL(10, 8) NOT NULL,
        lng DECIMAL(11, 8) NOT NULL,
        speed DECIMAL(5, 2),
        heading DECIMAL(5, 2),
        timestamp DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rakeId (rakeId),
        INDEX idx_timestamp (timestamp)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // Create rakes table
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS rakes (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        rakeId VARCHAR(255) UNIQUE NOT NULL,
        material VARCHAR(255),
        quantity INT,
        source VARCHAR(255),
        eta DATETIME,
        status ENUM('inbound', 'loading', 'unloading', 'dispatched') DEFAULT 'inbound',
        priority INT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_rakeId (rakeId)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // Create zones table
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS zones (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        polygon JSON NOT NULL,
        expectedDwellMinutes INT DEFAULT 30,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_name (name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // Create tat_events table
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS tat_events (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        rakeId VARCHAR(255) NOT NULL,
        zoneId BIGINT,
        entryAt DATETIME NOT NULL,
        exitAt DATETIME,
        dwellSeconds INT,
        idleSeconds INT DEFAULT 0,
        is_delayed BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rakeId (rakeId),
        INDEX idx_zoneId (zoneId),
        FOREIGN KEY (zoneId) REFERENCES zones(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    console.log('Database tables initialized successfully');
  } finally {
    conn.release();
  }
}

export function getPool() {
  if (!pool) {
    throw new Error('MySQL pool is not initialized');
  }
  return pool;
}

export async function closeMysql() {
  if (pool) {
    await pool.end();
  }
}
