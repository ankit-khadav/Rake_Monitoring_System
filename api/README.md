# API Setup

This API is a TypeScript Express server with Socket.io and MySQL connection support.

## Prerequisites

- Node.js 20
- npm
- MySQL 5.7+ or MariaDB

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a local `.env` file from `.env.example` if needed:
   ```bash
   cp .env.example .env
   ```

3. Update `.env` with your MySQL credentials:
   ```
   DB_HOST=localhost
   DB_USER=root
   DB_PASSWORD=your_password
   DB_NAME=rake
   DB_PORT=3306
   ```

## Run

Start the API:
```bash
npm run dev
```

## Verify

1. Start MySQL via Docker:
   ```bash
   docker compose up -d mysql
   ```

2. Copy and configure env:
   ```bash
   cp .env.example .env
   ```

3. Start the API:
   ```bash
   npm run dev
   ```

4. Check health — should return:
   ```json
   { "status": "ok", "db": "connected" }
   ```

   ```bash
   curl http://localhost:5000/health
   ```

If MySQL is not running you'll see `{ "status": "error", "db": "disconnected" }`.
