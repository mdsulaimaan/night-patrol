# Finding Fix Brief

## Finding Details
- **Rule**: python:S4502
- **File**: bad/vulpy-ssl.py
- **Line**: 12
- **Message**: Make sure disabling CSRF protection is safe here.
- **Severity**: CRITICAL

## Rule Description
<p>Cross-site request forgery (CSRF) forces an authenticated user to perform unintended state-changing actions in a web application. This rule detects
when CSRF protection is explicitly disabled or missing from an application.</p>
<h2>Why is this an issue?</h2>
<p>When CSRF protection is disabled or bypassed, an attacker can trick a logged-in user into submitting requests the application treats as
authenticated. The rule flags configurations that disable framework CSRF middleware, exempt specific routes or views, or leave unsafe HTTP methods
unprotected.</p>
<h3>What is the potential impact?</h3>
<h4>Unauthorized state changes</h4>
<p>An attacker can change passwords, transfer funds, modify data, or perform other privileged operations using the victim’s session.</p>
<h4>Account compromise</h4>
<p>Successful CSRF attacks can lead to full account takeover when combined with sensitive actions such as email or credential changes.</p>
<h2>How to fix it in Django</h2>
<p>Enable <code>django.middleware.csrf.CsrfViewMiddleware</code> in settings and do not exempt views from CSRF protection unless strictly
necessary.</p>
<h3>Code examples</h3>
<p>Disabling or bypassing CSRF protection allows an authenticated user’s browser to execute state-changing requests the user did not intend.</p>
<h4>Noncompliant code example</h4>
<p><code>django.middleware.csrf.CsrfViewMiddleware</code> is not used in the <a href="https://docs.djangoproject.com/en/3.0/topics/settings/">Django
settings</a>:</p>
<pre data-diff-id="1" data-diff-type="noncompliant">
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
] # Noncompliant: django.middleware.csrf.CsrfViewMiddleware is missing
</pre>
<p>The CSRF protection is disabled on a view:</p>
<pre data-diff-id="2" data-diff-type="noncompliant">
@csrf_exempt # Noncompliant
def example(request):
    return HttpResponse("default")
</pre>
<h4>Compliant solution</h4>
<p>Protect all views with <code>django.middleware.csrf.CsrfViewMiddleware</code>:</p>
<pre data-diff-id="1" data-diff-type="compliant">
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]
</pre>
<p>Do not disable the CSRF protection on specific views:</p>
<pre data-diff-id="2" data-diff-type="compliant">
def example(request):
    return HttpResponse("default")
</pre>
<h2>Resources</h2>
<h3>Documentation</h3>
<ul>
  <li><a href="https://docs.djangoproject.com/en/3.0/ref/csrf/">Django</a> - Cross Site Request Forgery protection</li>
  <li><a href="https://flask-wtf.readthedocs.io/en/latest/csrf.html">Flask-WTF</a> - CSRF protection</li>
  <li><a href="https://owasp.org/www-community/attacks/csrf">OWASP</a> - Cross-Site Request Forgery</li>
</ul>
<h3>Articles &amp; blog posts</h3>
<ul>
  <li>PortSwigger - <a href="https://portswigger.net/research/web-storage-the-lesser-evil-for-session-tokens">Web storage: the lesser evil for session
  tokens</a></li>
</ul>
<h3>Standards</h3>
<ul>
  <li>OWASP - <a href="https://owasp.org/Top10/A01_2021-Broken_Access_Control/">Top 10 2021 Category A1 - Broken Access Control</a></li>
  <li>CWE - <a href="https://cwe.mitre.org/data/definitions/352">CWE-352 - Cross-Site Request Forgery (CSRF)</a></li>
  <li>OWASP - <a href="https://github.com/OWASP/Top10/blob/master/2017/en/0xa6-security-misconfiguration.md">Top 10 2017 Category A6 - Security
  Misconfiguration</a></li>
  <li>STIG Viewer - <a href="https://stigviewer.com/stigs/application_security_and_development/2024-12-06/finding/V-222603">Application Security and
  Development: V-222603</a> - The application must protect from Cross-Site Request Forgery (CSRF) vulnerabilities.</li>
</ul>

## Instructions
1. Fix ONLY this issue with the smallest safe change.
2. Add or update a pytest test in `tests/` that fails on the old code and passes on your fix.
3. Run pytest to verify all tests pass.
4. Do NOT touch other issues or change the smoke tests.
5. Finish with a two-sentence summary of what changed and why it is safe.
