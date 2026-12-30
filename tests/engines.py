from fixture import Handler, ThreadingHTTPServer
from threading import Thread
import subprocess
import sys
import json
from pathlib import Path


def check(name, **config):
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        origin = 'http://127.0.0.1:%s' % server.server_port
        run = subprocess.run([sys.executable, '-I', 'workers/'+name+'.py'],
                             input=json.dumps(dict(origin=origin, path='/', **config)),
                             text=True, capture_output=True, timeout=25)
        assert run.returncode == 0, run.stderr
        return json.loads(run.stdout.splitlines()[-1])
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    stats = check('load', duration=3, users=2, think=250, spawn=2, profile='Load', budget=5000)
    assert 0 < stats['requests'] <= 12 and stats['passed'], stats
    print(stats)
    result = check('browser', browser='chromium', mobile=True, actions=[
        dict(type='fill', selector='#q', value='local'),
        dict(type='click', selector='a')])
    assert result.pop('image') and result['passed'] and result['completed'] == 2, result
    print(result)
