"""Exercise the production React bundle using the Rust CLI as an IPC bridge."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from fixture import Handler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import tempfile
from threading import Thread
from playwright.sync_api import sync_playwright
import sys

binary = Path('src-tauri/target/debug/pulsebench' + ('.exe' if sys.platform == 'win32' else ''))
site = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory='dist'))
target = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
for server in [site, target]:
    Thread(target=server.serve_forever, daemon=True).start()

with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    db = Path(temp) / 'test.sqlite'
    origin = f'http://127.0.0.1:{target.server_port}'
    process = subprocess.Popen([binary, '--stdio', db], stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, text=True)

    def dispatch(command, message):
        assert command == 'dispatch'
        print(json.dumps(message), file=process.stdin, flush=True)
        return json.loads(process.stdout.readline())

    browser = pw.chromium.launch()
    page = browser.new_page()
    page.on('pageerror', lambda e: print('Page error', e))
    page.set_default_timeout(7000)
    page.expose_function('dispatch', dispatch)
    page.add_init_script('''window.__TAURI_INTERNALS__={invoke:async(...args)=>{
       const response=await window.dispatch(...args)
       if(response.error)throw Error(response.error)
       return response.result
    }}''')
    page.goto(f'http://127.0.0.1:{site.server_port}')

    def click(name):
        page.get_by_role('button', name=name, exact=True).click()

    try:
        click('Settings')
        page.get_by_label('AI provider').select_option('OpenAI')
        page.get_by_label('Model ID').fill('example-model')
        page.get_by_label('OpenAI API key').fill('dummy-secret-for-ui-test')
        page.get_by_role('combobox', name='Appearance').select_option('Light')
        page.get_by_label('Duration (s)').fill('3')
        click('Save settings')
        page.get_by_text('Settings saved.').wait_for()
        assert 'dummy-secret' not in page.evaluate('JSON.stringify(localStorage)')
        assert page.locator('.app.light').count()
        click('Overview')
        click('Settings')
        page.get_by_text('OpenAI key set for this session').wait_for()
        assert page.get_by_label('Model ID').input_value()=='example-model'
        click('Remove key')
        page.get_by_text('Session key removed.').wait_for()
        click('Overview')
        click('New project')
        page.get_by_label('name', exact=True).fill('Local integration')
        page.get_by_label('Loopback URL').fill(origin)
        page.get_by_role('checkbox').check()
        click('Save project')
        page.get_by_role('heading', name='API Requests').wait_for()
        page.get_by_role('button', name='About API Requests').hover()
        page.get_by_role('tooltip').wait_for()
        page.keyboard.press('Escape')
        for name in ['Overview','Projects','Run history','System monitor','Performance lab',
                     'Browser lab','Findings','Compare & export','API Requests']:
            click(name)
            if name in ('Overview','Projects'):
                assert not page.locator('.page-help').count()
            else:
                click('About ' + name)
                page.get_by_role('tooltip').wait_for()
                page.keyboard.press('Escape')
                page.get_by_role('tooltip').wait_for(state='hidden')
        page.get_by_placeholder('Suite name').fill('Health')
        click('Save suite')
        page.get_by_role('button', name='Health', exact=True).wait_for()
        click('Send')
        page.get_by_label('Output', exact=True).get_by_text('HTTP 200').wait_for()
        assert not page.locator('.dialog').count()
        page.get_by_text('AI review · OpenAI').click()
        click('Preview prompt')
        click('Send to OpenAI')
        page.get_by_text('Add your OpenAI API key in Settings', exact=False).wait_for()
        click('Performance lab')
        assert page.get_by_label('Duration (s)').input_value()=='3'
        click('Settings')
        click('Restore defaults')
        click('Save settings')
        page.get_by_text('Settings saved.').wait_for()
        click('API Requests')
        page.get_by_label('Path', exact=True).fill('/fail')
        click('Send')
        page.get_by_label('Output', exact=True).get_by_text('HTTP 503').wait_for()
        assert not page.locator('.dialog').count()
        click('Overview')
        page.get_by_text('Failed', exact=True).wait_for()
        page.get_by_text('Passed', exact=True).wait_for()
        assert page.locator('section svg:not(.lucide)').first.bounding_box()['width'] > 350
        page.screenshot(path=str(Path(temp) / 'ui.png'))
        if Path('.local').is_dir():
            page.screenshot(path='.local/ui.png')
        click('Findings')
        page.get_by_placeholder('Issue title').fill('Fixture returned 503')
        click('Add finding')
        page.get_by_text('Fixture returned 503').wait_for()
        click('Compare & export')
        click('JSON')
        page.locator('code').first.wait_for()
        report = json.loads(next(Path(temp).glob('*.json')).read_text())
        assert len(report['runs']) == 2 and len(report['findings']) == 1
        assert 'Local fixture' not in str(report)
        click('System monitor')
        click('Check dependencies')
        page.get_by_text('locust', exact=True).wait_for()
        click('Performance lab')
        page.get_by_label('Duration (s)').fill('2')
        click('Run test')
        click('Confirm')
        stop = page.locator('.heading').get_by_role('button', name='Stop')
        page.locator('.heading .stop-test:enabled').wait_for()
        page.get_by_role('table', name='Run totals').wait_for(timeout=15000)
        assert stop.is_disabled() and not page.locator('.dialog').count()
        assert page.get_by_role('table', name='Progress by second').locator('tbody tr').count() == 2
        page.get_by_text('Requests per second', exact=True).wait_for()
        click('View result JSON')
        assert 'samples' in json.loads(page.locator('.dialog pre').inner_text())
        page.keyboard.press('Escape')
        click('Browser lab')
        click('Run test')
        click('Confirm')
        page.get_by_alt_text('Browser result').wait_for(timeout=18000)
        click('Pin baseline')
        click('Compare pixels')
        page.get_by_text('0.000% of pixels', exact=False).wait_for()
        page.get_by_text('Optional local model review').click()
        click('Preview prompt')
        page.get_by_text('Explain these local software', exact=False).wait_for()
        page.keyboard.press('Escape')
        for path, code in [('/', 0), ('/fail', 1), ('//bad', 2)]:
            msg = dict(op='execute', args=dict(id=1, origin=origin, steps=[dict(method='GET', path=path)]))
            cmd = subprocess.run([binary, '--run', db], input=json.dumps(msg), text=True, capture_output=True)
            assert cmd.returncode == code, cmd
        print('UI, persistence, exports and CLI passed')
    except Exception:
        print(page.locator('body').inner_text()[:800])
        raise
    finally:
        browser.close()
        process.stdin.close()
        process.wait(timeout=5)
        for server in [target, site]:
            server.shutdown()
