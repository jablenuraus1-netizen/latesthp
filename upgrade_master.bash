#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:-.}"
cd "$ROOT"

echo "[1/5] Vite proxy + API error handling..."
node - <<'JS'
const fs = require('fs');
const vcPath = 'client/vite.config.ts';
if (fs.existsSync(vcPath)) {
  let vc = fs.readFileSync(vcPath, 'utf8').replace(/http:\/\/localhost:3001/g, 'http://127.0.0.1:3001');
  if (!vc.includes('strictPort')) vc = vc.replace(/port:\s*5173/, 'port: 5173,\n    strictPort: true');
  fs.writeFileSync(vcPath, vc, 'utf8');
}
const apiPath = 'client/src/lib/api.ts';
if (fs.existsSync(apiPath)) {
  let api = fs.readFileSync(apiPath, 'utf8');
  if (!api.includes('Backend API is not responding')) {
    api = api.replace(/await res\.json\(\)/g, 'await res.text().then((t) => { if (!t) throw new Error("Backend API is not responding on port 3001. Run START_HMS.bat."); return JSON.parse(t); })');
    fs.writeFileSync(apiPath, api, 'utf8');
  }
}
JS

echo "[2/5] Doctor -> Book Appointment deep-link..."
node - <<'JS'
const fs = require('fs');
const docPath = 'client/src/pages/doctors/DoctorsPage.tsx';
if (fs.existsSync(docPath)) {
  let doc = fs.readFileSync(docPath, 'utf8');
  if (!doc.includes('/appointments?doctorId=')) {
    doc = doc.replace(
      '<button\n                        type="button"\n                        onClick={() => openEdit(d)}',
      '<button\n                        type="button"\n                        onClick={() => navigate(`/appointments?doctorId=${d.id}`)}\n                        className="px-2 py-1 text-xs rounded border border-blue-300 text-blue-700 hover:bg-blue-50"\n                      >\n                        Book\n                      </button>\n                      <button\n                        type="button"\n                        onClick={() => openEdit(d)}'
    );
    fs.writeFileSync(docPath, doc, 'utf8');
  }
}
const appPath = 'client/src/pages/appointments/AppointmentsPage.tsx';
if (fs.existsSync(appPath)) {
  let ap = fs.readFileSync(appPath, 'utf8');
  if (!ap.includes('useSearchParams')) {
    ap = ap.replace("import { apiFetch } from '../../lib/api';", "import { useSearchParams } from 'react-router-dom';\nimport { apiFetch } from '../../lib/api';");
    ap = ap.replace("const [open, setOpen] = useState(false);", "const [searchParams] = useSearchParams();\n  const preDoctorId = searchParams.get('doctorId') || '';\n  const [open, setOpen] = useState(Boolean(preDoctorId));");
    ap = ap.replace("const [form, setForm] = useState({ patientId: '', doctorId: '', scheduledAt: '', reason: '' });", "const [form, setForm] = useState({ patientId: '', doctorId: preDoctorId, scheduledAt: '', reason: '' });");
    fs.writeFileSync(appPath, ap, 'utf8');
  }
}
JS

echo "[3/5] Verifying App.tsx exports..."
node - <<'JS'
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync('client/src/App.tsx', 'utf8');
const imports = [...app.matchAll(/import\s+\{\s*([^}]+)\s*\}\s+from\s+['"](\.\/pages\/[^'"]+)['"]/g)];
let bad = 0;
for (const [, names, rel] of imports) {
  const file = path.join('client', 'src', rel + (rel.endsWith('.tsx') ? '' : '.tsx'));
  if (!fs.existsSync(file)) { console.log('  MISSING FILE:', file); bad++; continue; }
  const src = fs.readFileSync(file, 'utf8');
  for (const n of names.split(',').map((x) => x.trim()).filter(Boolean)) {
    if (!new RegExp(`export\\s+(function|const|class)\\s+${n}\\b`).test(src)) { console.log(`  MISSING EXPORT "${n}" in ${file}`); bad++; }
  }
}
if (bad) process.exit(1);
console.log(`  OK: ${imports.length} page imports verified`);
JS

echo "[4/5] TypeScript checks..."
(cd server && npx tsc --noEmit) && echo "  OK: server tsc clean"
(cd client && npx tsc --noEmit) && echo "  OK: client tsc clean"

echo "[5/5] Live API smoke test..."
node - <<'JS'
const BASE = 'http://127.0.0.1:3001/api';
const eps = ['/health','/patients','/employees','/departments','/appointments','/emr','/prescriptions','/wards','/admissions','/emergency','/ambulances','/surgery','/surgery/theaters','/lab/tests','/lab/orders','/radiology','/pharmacy/medicines','/pharmacy/movements','/inventory/low-stock','/suppliers','/suppliers/pos','/billing/invoices','/payments','/insurance/providers','/insurance/claims','/attendance','/shifts','/leaves','/payroll','/notifications','/dashboard'];
(async () => {
  try { const h = await fetch(`${BASE}/health`); if (!h.ok) throw new Error(); }
  catch { console.log('  SKIP: API not running (double-click START_HMS.bat first)'); return; }
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'super_admin@hospital.com', password: 'Admin@123' }) });
  const d = await r.json();
  const token = d?.data?.accessToken || d?.accessToken || d?.token;
  if (!token) { console.log('  FAIL: login', r.status); return; }
  let ok = 0; const fails = [];
  for (const ep of eps) {
    const res = await fetch(`${BASE}${ep}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) ok++; else fails.push(`${res.status} ${ep}`);
  }
  console.log(`  RESULT: ${ok}/${eps.length} endpoints OK`);
  if (fails.length) console.log('  FAILED:', fails.join(', '));
})();
JS

echo "DONE!"
