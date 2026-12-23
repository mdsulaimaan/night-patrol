# Finding Fix Brief

## Finding Details
- **Rule**: pythonsecurity:S3649
- **File**: bad/libuser.py
- **Line**: 53
- **Message**: SQL Injection via HTML form field in libuser.password_change()
- **Severity**: BLOCKER

## Rule Description
<h2>Why is this an issue?</h2>
<p>Database injections (such as SQL injections) occur in an application when the application retrieves data from a user or a third-party service and
inserts it into a database query without sanitizing it first.</p>
<p>If an application contains a database query that is vulnerable to injections, it is exposed to attacks that target any database where that query is
used.</p>
<p>A user with malicious intent is able to modify the existing query to change its logic to a malicious one.</p>
<p>After creating the malicious request, the attacker can attack the databases affected by this vulnerability without relying on any
pre-requisites.</p>
<h3>What is the potential impact?</h3>
<p>In the context of a web application that is vulnerable to SQL injection:
  <br>
  After discovering the injection, attackers inject data into the vulnerable field to execute malicious commands in the affected databases.</p>
<p>Below are some real-world scenarios that illustrate some impacts of an attacker exploiting the vulnerability.</p>
<h4>Identity spoofing and data manipulation</h4>
<p>A malicious database query enables privilege escalation or direct data leakage from one or more databases. This threat is the most widespread
impact.</p>
<h4>Data deletion and denial of service</h4>
<p>The malicious query makes it possible for the attacker to delete data in the affected databases.
  <br>
  This threat is particularly insidious if the attacked organization does not maintain a disaster recovery plan (DRP).</p>
<h4>Chaining DB injections with other vulnerabilities</h4>
<p>Attackers who exploit SQL injections rely on other vulnerabilities to maximize their profits.
  <br>
  Most of the time, organizations overlook some defense in depth measures because they assume attackers cannot reach certain points in the
  infrastructure. This misbehavior can lead to multiple attacks with great impact:</p>
<ul>
  <li>When secrets are stored unencrypted in databases: Secrets can be exfiltrated and lead to compromise of other components.</li>
  <li>If server-side OS and/or database permissions are misconfigured, injection can lead to remote code execution (RCE).
    <ul>
      <li>See <a href="https://blog.sonarsource.com/exploiting-hibernate-injections/">our article on this topic</a></li>
    </ul></li>
</ul>
<h2>How to fix it in SQLAlchemy</h2>
<h3>Code examples</h3>
<p>The following code is an example of an overly simple data retrieval function. It is vulnerable to SQL injection because user-controlled data is
inserted directly into a query string: The application assumes that incoming data always has a specific range of characters and ignores that some
characters may change the query logic to a malicious one.</p>
<p>In this particular case, the query can be exploited with the following string:</p>
<pre>
' OR '1'='1
</pre>
<p>Using the UNION clause, an attacker would also be able to perform queries against other tables and combine the returned data within the same query
result.</p>
<h4>Noncompliant code example</h4>
<pre data-diff-id="1" data-diff-type="noncompliant">
from flask import request
import sqlalchemy

@app.route('/example')
def get_users():
    user = request.args["user"]
    engine = sqlalchemy.create_engine(connection_string)
    conn = engine.connect()

    conn.execute("SELECT user FROM users WHERE user = '" + user + "'") # Noncompliant
</pre>
<h4>Compliant solution</h4>
<pre data-diff-id="1" data-diff-type="compliant">
from flask import request
import sqlalchemy

@app.route('/example')
def get_users():
    user = request.args["user"]
    engine = sqlalchemy.create_engine(connection_string)
    metadata = sqlalchemy.MetaData(bind=conn, reflect=True)
    users = metadata.tables['users']
    conn = engine.connect()

    sql = users.select().where(users.c.user == user)
    conn.execute(sql)
</pre>
<h3>How does this work?</h3>
<h4>Use secure APIs</h4>
<p>Some frameworks provide a database abstraction layer that frees the developers from sanitizing or writing prepared statements.</p>
<p>These provided APIs can be described as "secure by design".
  <br>
  By providing a builder pattern with parameter binding behind the scenes, <code>SQLAlchemy</code> can be called "secure by design" as it adds
  multiple layers of security to the code while keeping the codebase shorter.</p>
<p><strong>Note</strong>: These types of APIs can also provide "raw" functions or equivalents. These functions allow developers to create complex
queries using the user-friendly builder pattern.
  <br>
  These methods should be considered unsafe and should not be used with untrusted data. For example, <code>SQLAlchemy</code> exposes
  <code>sqlalchemy.text()</code> that is prone to injections.</p>
<h2>Resources</h2>
<h3>Articles &amp; blog posts</h3>
<ul>
  <li><a href="https://blog.sonarsource.com/exploiting-hibernate-injections/">SonarSource, Exploiting Hibernate Injections</a></li>
  <li><a href="https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html">OWASP, SQL Injection Prevention Cheat
  Sheet</a></li>
</ul>
<h3>Standards</h3>
<ul>
  <li>OWASP - <a href="https://owasp.org/Top10/A03_2021-Injection/">Top 10 2021 Category A3 - Injection</a></li>
  <li>OWASP - <a href="https://github.com/OWASP/Top10/blob/master/2017/en/0xa1-injection.md">Top 10 2017 Category A1 - Injection</a></li>
  <li>CWE - <a href="https://cwe.mitre.org/data/definitions/20">CWE-20 - Improper Input Validation</a></li>
  <li>CWE - <a href="https://cwe.mitre.org/data/definitions/89">CWE-89 - Improper Neutralization of Special Elements used in an SQL Command</a></li>
  <li><a
  href="https://cmu-sei.github.io/secure-coding-standards/sei-cert-oracle-coding-standard-for-java/rules/input-validation-and-data-sanitization-ids/ids00-j">CERT, IDS00-J.</a> - Prevent SQL injection</li>
  <li>STIG Viewer - <a href="https://stigviewer.com/stigs/application_security_and_development/2024-12-06/finding/V-222607">Application Security and
  Development: V-222607</a> - The application must not be vulnerable to SQL Injection.</li>
  <li>STIG Viewer - <a href="https://stigviewer.com/stigs/application_security_and_development/2024-12-06/finding/V-222609">Application Security and
  Development: V-222609</a> - The application must not be subject to input handling vulnerabilities.</li>
</ul>

## Instructions
1. Fix ONLY this issue with the smallest safe change.
2. Add or update a pytest test in `tests/` that fails on the old code and passes on your fix.
3. Run pytest to verify all tests pass.
4. Do NOT touch other issues or change the smoke tests.
5. Finish with a two-sentence summary of what changed and why it is safe.
