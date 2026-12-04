"""Public deployment checks. Credentials/tokens are never printed.

WHAT THIS SCRIPT DOES
    Called by .github/workflows/deploy.yml after a deployment:
        python3 deploy/smoke_test.py SERVICE_URL
    It checks the live service and exits non-zero (failing the workflow) if any
    check fails. Each public check is retried up to 5 times, 3 seconds apart, to
    tolerate Cloud Run cold starts.

    Checks (in order)
      1. GET /api/health      -> {"status": "ok"}
      2. GET /api/ready       -> {"db": "connected"}   (proves the DB works)
      3. GET /                -> HTML page (the built React app is served)
      4. Required login test -> login, /api/auth/me, /api/summaries, logout.
         SMOKE_EMAIL and SMOKE_PASSWORD are both required. The session is always
         logged out, even if a check fails.

IMPORTANT
    Uses only the Python standard library (no pip install needed).
    Offline unit tests: deploy/tests/test_smoke.py

REFERENCES
    - urllib.request : https://docs.python.org/3/library/urllib.request.html
    - unittest.mock  : https://docs.python.org/3/library/unittest.mock.html

CHANGE ME (groups using another tech stack):
    - the endpoint paths and expected responses in check() below
      (/api/health, /api/ready, /, /api/categories, /api/auth/*)
    - the login/logout endpoints and the 'token' field of the login response
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request


# --- HTTP helper --------------------------------------------------------------
# Returns the response body (bytes). Raises on HTTP errors / timeouts.
def request(base, path, data=None, token=None):
    headers = {}
    if data is not None:
        headers['Content-Type'] = 'application/json'
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(base + path, headers=headers,
        data=json.dumps(data).encode() if data is not None else None)
    with urllib.request.urlopen(req, timeout=30) as response:
        return response.read()


def check(base):
    # Login must be tested on every deployment; never silently skip it.
    email, password = os.getenv('SMOKE_EMAIL'), os.getenv('SMOKE_PASSWORD')
    if not email or not password:
        raise RuntimeError('SMOKE_EMAIL and SMOKE_PASSWORD are required.')

    # --- Public checks (CHANGE ME: paths + predicates for your own API) -------
    for path, predicate in (
        ('/api/health', lambda b: json.loads(b).get('status') == 'ok'),
        ('/api/ready', lambda b: json.loads(b).get('db') == 'connected'),
        ('/', lambda b: b'<html' in b.lower()),
    ):
        # Retry: a cold Cloud Run instance may need a few seconds to start.
        for attempt in range(5):
            try:
                if not predicate(request(base, path)):
                    raise ValueError('Unexpected response')
                break
            except (urllib.error.URLError, TimeoutError, ValueError):
                if attempt == 4:
                    raise RuntimeError('Smoke check failed: ' + path) from None
                time.sleep(3)
        print('PASS ' + path)

    # --- Required authenticated checks ---------------------------------------
    token = None
    try:
        login = json.loads(request(base, '/api/auth/login', {'email': email, 'password': password}))
        token = login['token']
        print('PASS login')
        me = json.loads(request(base, '/api/auth/me', token=token))
        if not isinstance(me, dict) or 'user' not in me:
            raise ValueError('Unexpected current-user response')
        print('PASS /api/auth/me')
        summary = json.loads(request(base, '/api/summaries', token=token))
        if not isinstance(summary, dict) or not {'income', 'expenses', 'loansGivenOutstanding', 'loansTakenOutstanding'}.issubset(summary):
            raise ValueError('Unexpected financial summary response')
        print('PASS /api/summaries')
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, TypeError):
        raise RuntimeError('Login smoke check failed') from None
    finally:
        # Always end the session, even when a check above failed.
        if token:
            request(base, '/api/auth/logout', data={}, token=token)
            print('PASS logout')


# --- Entry point ----------------------------------------------------------------
if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 deploy/smoke_test.py SERVICE_URL')
    check(sys.argv[1].rstrip('/'))
