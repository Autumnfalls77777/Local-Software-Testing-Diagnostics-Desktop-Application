from locust import HttpUser, task, constant
from locust.env import Environment
import gevent
from gevent.lock import Semaphore
import json
import sys
import time

cfg = json.load(sys.stdin)
limit = Semaphore()
issued = 0
last = 0
duration = cfg["duration"]
users = cfg["users"]
profile = cfg["profile"]


class Visitor(HttpUser):
    host = cfg["origin"]
    wait_time = constant(cfg["think"] / 1000)

    @task
    def visit(self):
        global issued, last
        with limit:
            gevent.sleep(max(0, last + 0.25 - time.monotonic()))
            if issued >= 120 or time.monotonic() >= deadline:
                gevent.sleep(0.25)
                return
            last = time.monotonic()
            issued += 1
        self.client.trust_env = False
        with self.client.get(cfg["path"], timeout=3, allow_redirects=False,
                             catch_response=True, stream=True) as response:
            if not 200 <= response.status_code < 300:
                response.failure("Non-success response")
            response.close()


def snapshot():
    stats = env.stats.total
    n = stats.num_requests
    return dict(requests=n, failures=stats.num_failures,
                errorPercent=round(100 * stats.num_failures / n, 2) if n else None,
                rps=round(n / max(time.monotonic() - started, 0.001), 2),
                histogram=stats.response_times,
                **{f"p{p}": stats.get_response_time_percentile(p / 100) if n else None
                   for p in (50, 95, 99)})


env = Environment(user_classes=[Visitor])
runner = env.create_local_runner()
started = time.monotonic()
deadline = started + duration
samples = []
previous = 0
target = 0
for second in range(duration):
    phase = second / duration
    count = users
    if profile == "Spike":
        count = users if 0.3 <= phase < 0.65 else 1
    elif profile == "Stress":
        count = max(1, round(users * (1 - abs(2 * phase - 1))))
    elif profile == "Capacity":
        count = 1 + int(users * phase)
    if count != target:
        runner.start(count, spawn_rate=cfg["spawn"])
        target = count
    gevent.sleep(max(0, started + second + 1 - time.monotonic()))
    stats = snapshot()
    row = dict(second=second+1, users=runner.user_count, requests=stats["requests"],
               rps=stats["requests"]-previous, p95=stats["p95"], failures=stats["failures"])
    previous = stats["requests"]
    samples.append(row)
    print(json.dumps(row), flush=True)
runner.quit()
stats = snapshot()
print(json.dumps(dict(**stats, samples=samples, profile=profile,
                      passed=stats["requests"] > 0 and not stats["failures"] and
                      stats["p95"] is not None and stats["p95"] <= cfg["budget"])))
