#!/usr/bin/env bash
set -uo pipefail

# Hospital HMS — Full Diagnostic & Audit Report Script
# Run inside hospital-hms/ (or pass path) and paste the printed report back for debugging.

PROJECT_DIR="${1:-.}"
if [ ! -f "${PROJECT_DIR}/package.json" ]; then
  echo "Error: Run inside hospital-hms/ or pass path: bash audit_hms.bash <path>"
  exit 1
fi
cd "${PROJECT_DIR}"

REPORT_FILE="audit-report.txt"
exec > >(tee "${REPORT_FILE}") 2>&1

echo "================================================================"
echo "HOSPITAL HMS AUDIT REPORT — $(date)"
echo "================================================================"

echo ""
echo "[1] FILE & ROUTE INVENTORY"
echo "Server route files: $(ls server/src/routes/*.ts 2>/dev/null | wc -l)"
echo "Client page files : $(find client/src/pages -name '*.tsx' 2>/dev/null | wc -l)"
echo "Prisma models     : $(grep -c '^model ' prisma/schema.prisma 2>/dev/null || echo 0)"
echo "Sidebar NAV_ITEMS : $(grep -c "{ label: '" client/src/lib/constants.ts 2>/dev/null || echo 0)"
echo "App.tsx Routes    : $(grep -c '<Route path=' client/src/App.tsx 2>/dev/null || echo 0)"

echo ""
echo "[2] RAW JSON FALLBACK CHECK (OperationsPage / EnterprisePage)"
if [ -f client/src/components/ui/CrudModule.tsx ]; then
  echo "CrudModule.tsx: PRESENT"
else
  echo "CrudModule.tsx: MISSING (upgrade_crud_forms.bash not applied yet)"
fi
echo "Crud schemas defined: $(grep -c 'resources:' client/src/lib/crudSchemas.ts 2>/dev/null || echo 0)"
echo "Endpoints using raw JSON fallback:"
node -e '
  const fs = require("fs");
  const app = fs.readFileSync("client/src/App.tsx", "utf8");
  const schemas = fs.existsSync("client/src/lib/crudSchemas.ts")
    ? fs.readFileSync("client/src/lib/crudSchemas.ts", "utf8") : "";
  const matches = [...app.matchAll(/(?:OperationsPage|EnterprisePage|SpecialtyPage)[^>]*endpoint="([^"]+)"/g)].map(m => m[1]);
  const missing = matches.filter(ep => !schemas.includes(`"${ep}":`) && !schemas.includes(`  ${ep}:`) && !schemas.includes(`\x27${ep}\x27:`));
  console.log(missing.length ? missing.map(x => "  - " + x).join("\n") : "  None!");
' 2>/dev/null || echo "  (node check skipped)"

echo ""
echo "[3] SERVER ENV & DB PATH CHECK"
if [ -f server/.env ]; then
  grep '^DATABASE_URL=' server/.env || echo "DATABASE_URL missing in server/.env"
else
  echo "server/.env MISSING"
fi
ls -lh prisma/dev.db 2>/dev/null || echo "prisma/dev.db MISSING"

echo ""
echo "[4] LIVE API CHECK (http://localhost:3001)"
HEALTH=$(curl -s -m 3 http://localhost:3001/api/health || true)
echo "GET /api/health => ${HEALTH:-UNREACHABLE (is npm run dev running?)}"

echo ""
echo "[5] DATABASE TABLE ROW COUNTS (EMPTY TABLES FLAGGED)"
cat << 'EOF' > /tmp/hms_db_audit.ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient() as Record<string, any>;

async function run() {
  const keys = Object.keys(prisma).filter((k) => !k.startsWith('$') && !k.startsWith('_') && typeof prisma[k]?.count === 'function');
  const empty: string[] = [];
  const populated: string[] = [];
  for (const k of keys.sort()) {
    try {
      const c = await prisma[k].count();
      if (c === 0) empty.push(k);
      else populated.push(`${k}=${c}`);
    } catch {
      empty.push(`${k}(ERR)`);
    }
  }
  console.log(`Populated (${populated.length}):`);
  console.log("  " + populated.join(", "));
  console.log(`Empty (${empty.length}):`);
  console.log("  " + empty.join(", "));
  await prisma.$disconnect();
}
run().catch((e) => { console.error(e.message); process.exit(1); });
EOF
npx tsx /tmp/hms_db_audit.ts 2>&1 || echo "DB audit failed"
rm -f /tmp/hms_db_audit.ts

echo ""
echo "[6] TYPESCRIPT CHECK — SERVER"
(cd server && npx tsc --noEmit 2>&1 | head -n 40) || true

echo ""
echo "[7] TYPESCRIPT CHECK — CLIENT"
(cd client && npx tsc --noEmit 2>&1 | head -n 40) || true

echo ""
echo "================================================================"
echo "END OF AUDIT REPORT (also saved to ./${REPORT_FILE})"
echo "================================================================"