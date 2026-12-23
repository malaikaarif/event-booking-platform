// Security demo (npm start must be running):   npm run demo:security
const API = process.env.API ?? "http://localhost:3000/api";
async function call(path, { method = "GET", token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
let failed = 0;
function show(title, r, expected) {
  const ok = r.status === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${title}  ->  ${r.status} ${r.data.error ?? ""} (expected ${expected})`);
}
const login = (email, password) => call("/auth/login", { method: "POST", body: { email, password } });
const REPORT = "/admin/analytics/revenue-by-category";

const customer = await login("customer@evento.test", "customer123");
show("1. normal login", customer, 200);
show("2. wrong password", await login("customer@evento.test", "wrong-password"), 401);
show('3. injection {"$ne": null} as email and password', await login({ $ne: null }, { $ne: null }), 400);
show("3. injection in the URL (?city[$ne]=x)", await call("/events?city[$ne]=x"), 400);
show("4. admin report without a token", await call(REPORT), 401);
show("4. admin report with a fake token", await call(REPORT, { token: "not-a-real-token" }), 401);
show("5. customer opens an admin report", await call(REPORT, { token: customer.data.token }), 403);
show("5. customer tries to refresh the summary", await call("/admin/refresh-summary", { method: "POST", token: customer.data.token }), 403);
const attack = { email: { $ne: null }, password: { $ne: null } };
const broken = await call("/demo/vulnerable-login", { method: "POST", body: attack });
show("ATTACK on the vulnerable demo login: gets in without a password", broken, 200);
console.log("      logged in as:", broken.data.user?.email, broken.data.user?.role);
show("FIX: the same attack on the real login is refused", await call("/auth/login", { method: "POST", body: attack }), 400);
const admin = await login("admin@evento.test", "admin12345");
show("6. admin opens the report", await call(REPORT, { token: admin.data.token }), 200);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nSecurity demo passed.");
process.exit(failed ? 1 : 0);
