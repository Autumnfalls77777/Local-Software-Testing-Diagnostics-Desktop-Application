"""Deliberately slow and failing routes on loopback for integration testing."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import time


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/slow':
            time.sleep(.4)
        self.send_response(503 if self.path == '/fail' else 200)
        self.send_header('Content-Type', 'text/html' if self.path == '/' else 'application/json')
        self.end_headers()
        self.wfile.write(b'<title>Local fixture</title><input id="q"><a href="/health">Health</a>'
                         if self.path == '/' else b'{"service":"fixture"}')


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 48761), Handler).serve_forever()
