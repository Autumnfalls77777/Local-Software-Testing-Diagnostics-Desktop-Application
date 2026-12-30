"""Run both workers through a packaged CLI without a system Python on PATH."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tests'))
from fixture import Handler, ThreadingHTTPServer

with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1',0), Handler) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_port}'
    env=dict(os.environ, PATH=os.path.join(os.environ['SystemRoot'],'System32') if os.name=='nt' else '/nonexistent')
    for var in ('PULSEBENCH_PYTHON','PLAYWRIGHT_BROWSERS_PATH','VIRTUAL_ENV'):
        env.pop(var,None)
    def send(op, **args):
        response=subprocess.check_output([str(Path(sys.argv[1]).resolve()),'--stdio',str(Path(tmp)/'test.sqlite')],
            input=json.dumps(dict(op=op,args=args)),env=env, text=True,timeout=60)
        data=json.loads(response)
        assert 'result' in data, data
        return data['result']
    print(send('check'))
    project=send('save',project=dict(id=0,name='Demo',environment='Local',archived=False,origin=origin),approved=True)
    for kind,cfg in [('Locust',dict(profile='Load',duration=2,users=1,spawn=1,think=500,budget=5000)),
                     ('Playwright',dict(browser='chromium',mobile=False,actions=[]))]:
        result=send('worker',id=project,kind=kind,confirmed=True,config=dict(origin=origin,path='/',**cfg))
        assert result['run']['passed'],result['run']
        print(kind,'passed')
    server.shutdown()
