// Minimal stand-in for Supabase's API gateway: /rest/v1 -> PostgREST, /auth/v1 -> Supabase Auth, /storage/v1 -> Supabase Storage. Local dev/E2E only.
import http from "node:http";
const routes = [["/rest/v1", Number(process.env.PGRST_PORT ?? 54331)], ["/auth/v1", Number(process.env.AUTH_PORT ?? 54332)], ["/storage/v1", Number(process.env.STORAGE_PORT ?? 54333)]];
const port = Number(process.env.PORT ?? 54321);
http.createServer((req, res) => {
  const hit = routes.find(([p]) => req.url.startsWith(p));
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); return res.end(); }
  if (!hit) { res.writeHead(404); return res.end("no route"); }
  const [prefix, target] = hit;
  const headers = { ...req.headers, host: `127.0.0.1:${target}` };
  // Like Kong: if only an apikey is sent, use it as the bearer token.
  if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
  const up = http.request({ host: "127.0.0.1", port: target, method: req.method, path: req.url.slice(prefix.length) || "/", headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, { ...r.headers, "access-control-allow-origin": "*" });
    r.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(port, () => console.log(`gateway on :${port}`));
