# Hospital HMS

Full-stack Hospital Management System built with React, TypeScript, Express, and Prisma (SQLite).

## Status
- Modules: 86 (Phase 5)
- Database: 119 Prisma models / SQLite tables (all 119 populated with seed data)
- Frontend: 36 pages (32 interactive CRUD/workflow pages, 4 read-only views)
- TypeScript: Server and client compile cleanly with zero errors

## Local Setup
1. Copy server/.env.example to server/.env and update placeholder secrets.
2. Run: npm install && (cd server && npm install) && (cd client && npm install)
3. Run: (cd server && npx prisma generate && npx prisma db push)
4. Run: npm run dev
   - Backend API: http://localhost:3001/api/health
   - Frontend: http://localhost:5173
