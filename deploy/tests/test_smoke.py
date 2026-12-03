"""Offline unit tests for deploy/smoke_test.py (the network is mocked).

Run (repo root):  python3 -m unittest discover -s deploy/tests -p 'test_smoke.py'
CI runs it too (.github/workflows/ci-docker.yml).

Covers: public and authenticated checks pass; missing credentials fail; a DB that
is not ready fails even if HTTP answers; the session is logged out on failure.
CHANGE ME: if you change the endpoints in smoke_test.py, update `response()` below.
"""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('smoke', Path(__file__).parents[1] / 'smoke_test.py')
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)


class SmokeTests(unittest.TestCase):
    def response(self, base, path, data=None, token=None):
        return {
            '/api/health': b'{"status":"ok"}',
            '/api/ready': b'{"db":"connected"}',
            '/': b'<html></html>',
            '/api/auth/login': b'{"token":"test-session"}',
            '/api/auth/me': b'{"user":{"id":1}}',
            '/api/summaries': b'{"income":"0","expenses":"0","loansGivenOutstanding":"0","loansTakenOutstanding":"0"}',
            '/api/auth/logout': b'{}',
        }[path]

    @patch.dict('os.environ', {'SMOKE_EMAIL': 'smoke.user@money.local', 'SMOKE_PASSWORD': 'test-only'}, clear=True)
    def test_public_and_authenticated_checks_pass_and_report_login(self):
        from contextlib import redirect_stdout
        from io import StringIO
        output = StringIO()
        with patch.object(smoke, 'request', side_effect=self.response) as req, redirect_stdout(output):
            smoke.check('https://demo.test')
            self.assertEqual(req.call_count, 7)
        self.assertIn("'/api/summaries'", str(req.call_args_list))
        self.assertIn('PASS login', output.getvalue())
        self.assertIn('PASS /api/summaries', output.getvalue())

    @patch.dict('os.environ', {}, clear=True)
    def test_missing_login_credentials_fail_instead_of_skipping(self):
        with patch.object(smoke, 'request', side_effect=self.response):
            with self.assertRaisesRegex(RuntimeError, 'SMOKE_EMAIL and SMOKE_PASSWORD are required'):
                smoke.check('https://demo.test')

    @patch.dict('os.environ', {}, clear=True)
    def test_db_not_ready_fails_even_when_http_responds(self):
        def disconnected(base, path, **kwargs):
            return b'{"db":"disconnected"}' if path == '/api/ready' else self.response(base, path)
        with patch.dict('os.environ', {'SMOKE_EMAIL': 'smoke.user@money.local', 'SMOKE_PASSWORD': 'test-only'}, clear=True), \
                patch.object(smoke, 'request', side_effect=disconnected), patch.object(smoke.time, 'sleep'):
            with self.assertRaisesRegex(RuntimeError, '/api/ready'):
                smoke.check('https://demo.test')

    @patch.dict('os.environ', {'SMOKE_EMAIL': 'smoke@example.test', 'SMOKE_PASSWORD': 'test-only'}, clear=True)
    def test_session_is_logged_out_even_if_me_fails(self):
        def broken_me(base, path, data=None, token=None):
            if path == '/api/auth/me':
                raise ValueError('Broken response')
            return self.response(base, path, data, token)
        with patch.object(smoke, 'request', side_effect=broken_me) as req:
            with self.assertRaisesRegex(RuntimeError, 'Login smoke'):
                smoke.check('https://demo.test')
            self.assertEqual(req.call_args.args[1], '/api/auth/logout')


if __name__ == '__main__':
    unittest.main()
