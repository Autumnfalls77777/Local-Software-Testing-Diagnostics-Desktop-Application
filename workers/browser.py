import base64
import json
import sys
import time
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

cfg = json.load(sys.stdin)
origin = urlsplit(cfg['origin'])
result = dict(requests=0, blocked=0, failed=0, consoleErrors=0, completed=0)
last = 0


def route_request(route):
    global last
    request = route.request
    url = urlsplit(request.url)
    if ((url.scheme, url.netloc) != (origin.scheme, origin.netloc)
            or request.method not in ('GET', 'HEAD') or result['requests'] >= 100):
        result['blocked'] += 1
        route.abort()
        return
    time.sleep(max(0, last + .1 - time.monotonic()))
    last = time.monotonic()
    result['requests'] += 1
    # Fulfill manually so a redirect cannot escape interception.
    try:
        response = route.fetch(max_redirects=0, timeout=5000)
        if 300 <= response.status < 400:
            result['blocked'] += 1
            route.abort()
        else:
            if response.status >= 400:
                result['failed'] += 1
            route.fulfill(response=response)
    except Exception:
        result['failed'] += 1
        route.abort()


def console(msg):
    if msg.type == 'error':
        result['consoleErrors'] += 1


with sync_playwright() as pw:
    browser = getattr(pw, cfg['browser']).launch()
    size = (390, 844) if cfg['mobile'] else (1280, 800)
    context = browser.new_context(viewport=dict(zip(('width', 'height'), size)),
                                  service_workers='block', accept_downloads=False)
    context.route('**/*', route_request)
    context.route_web_socket('**/*', lambda ws: ws.close())
    context.on('console', console)
    page = context.new_page()
    page.set_default_timeout(6000)
    try:
        page.goto(cfg['origin'] + cfg['path'], wait_until='load', timeout=15000)
        for action in cfg['actions']:
            locator = page.locator(action['selector'])
            if action['type'] == 'fill':
                locator.fill(action['value'])
            elif action['type'] == 'click':
                locator.click()
            else:
                locator.wait_for(state='visible')
            result['completed'] += 1
        result['passed'] = not any(result[k] for k in ('failed', 'blocked', 'consoleErrors'))
    except Exception as e:
        result.update(passed=False, error=type(e).__name__)
    try:
        shot = page.screenshot(type='jpeg', quality=80, animations='disabled',
                               mask=[page.locator('input, textarea, [contenteditable]')])
        result['image'] = base64.b64encode(shot).decode('ascii')
    except Exception:
        result.update(passed=False, error='Screenshot unavailable')
    browser.close()
print(json.dumps(result))
