#!/usr/bin/env python3
"""Tiny in-memory mock of Turso /v2/pipeline for testing the EIDOLON cloud snapshot store.

Only used in local verification; it executes the small SQL subset emitted by
MbtiTursoSnapshotStore (CREATE TABLE IF NOT EXISTS / INSERT / INSERT OR REPLACE /
SELECT ... JOIN / DELETE). No auth validation is needed for the local test.
"""
import json
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 5101
LOG_PATH = r"C:\Users\CSH\Desktop\1\scripts\turso-snapshot-mock.log"
conn = sqlite3.connect(":memory:", check_same_thread=False)
conn.execute("PRAGMA journal_mode=MEMORY")
lock = threading.Lock()
stats = {"requests": 0, "failures": 0, "last_sql": "", "last_error": ""}


def cell(value):
    if value is None:
        return {"type": "null"}
    if isinstance(value, int):
        return {"type": "integer", "value": str(value)}
    if isinstance(value, float):
        return {"type": "real", "value": str(value)}
    return {"type": "text", "value": str(value)}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/stats":
            with lock:
                try:
                    chunks = conn.execute("SELECT COUNT(*), COALESCE(SUM(LENGTH(Data)),0) FROM MbtiDbSnapshotChunks").fetchone()
                except Exception:
                    chunks = (0, 0)
                try:
                    meta = conn.execute("SELECT Version, ChunkCount, ByteCount, UpdatedAt FROM MbtiDbSnapshotMeta WHERE Id=1").fetchone()
                except Exception:
                    meta = None
            self._send(200, {
                "requests": stats["requests"], "failures": stats["failures"],
                "chunkRows": chunks[0], "chunkChars": chunks[1], "meta": meta,
                "lastSql": stats["last_sql"][:160], "lastError": stats["last_error"],
            })
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/v2/pipeline":
            self._send(404, {"error": "not found"})
            return
        n = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(n).decode("utf-8"))
        results = []
        with lock:
            for req in body.get("requests", []):
                stats["requests"] += 1
                sql = req.get("stmt", {}).get("sql", "")
                stats["last_sql"] = sql
                try:
                    cur = conn.execute(sql)
                    if cur.description is not None:
                        cols = [{"name": d[0]} for d in cur.description]
                        rows = [[cell(v) for v in row] for row in cur.fetchall()]
                        result = {"cols": cols, "rows": rows, "affected_row_count": 0}
                    else:
                        conn.commit()
                        result = {"cols": [], "rows": [], "affected_row_count": cur.rowcount}
                    results.append({"type": "ok", "response": {"type": "execute", "result": result}})
                except Exception as ex:
                    stats["failures"] += 1
                    stats["last_error"] = str(ex)
                    results.append({"type": "error", "error": {"message": str(ex)}})
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": __import__("time").time(), "n": len(body.get("requests", [])), "sql": stats["last_sql"][:180]}, ensure_ascii=False) + "\n")
        self._send(200, {"results": results})


if __name__ == "__main__":
    print(f"Mock Turso snapshot server listening on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
