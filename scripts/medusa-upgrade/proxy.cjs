// http://localhost:9001 -> http://localhost:9000 with x-forwarded-proto: https (so the production build sets its session cookie)
const http = require("http")
http.createServer((req, res) => {
  const p = http.request({ host: "127.0.0.1", port: 9000, path: req.url, method: req.method, headers: { ...req.headers, "x-forwarded-proto": "https" } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
  p.on("error", (e) => { res.writeHead(502); res.end(String(e)) })
  req.pipe(p)
}).listen(9001, () => console.log("proxy on 9001"))
