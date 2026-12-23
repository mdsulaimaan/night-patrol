# Finding Fix Brief

## Finding Details
- **Rule**: pythonsecurity:S8705
- **File**: bad/brute.py
- **Line**: 21
- **Message**: Command Argument Injection via command-line argument
- **Severity**: MAJOR

## Rule Description
<h2>Why is this an issue?</h2>
<p>Large Language Models (LLMs) attempt to get out of their diverse sandboxes to get their tasks done, sometimes in ways which could break unexpected
systems. In addition to that, malicious users can apply direct or indirect prompt injection techniques, prompting it to use special characters.</p>
<p>In agentic workflows, these LLMs orchestrate tasks by invoking external tools, including <strong>CLI programs</strong>. For this reason, providing
uncontrolled argument access to an LLM via direct access to sensitive operations may turn out to be dangerous.</p>
<h3>What is the potential impact?</h3>
<p>An attacker exploiting an argument injection vulnerability will be able to add arbitrary arguments to a system command call. Depending on the
command the arguments are added to, this might lead to arbitrary command execution.</p>
<p>The impact depends on the access control measures taken on the target system OS. In the worst-case scenario, the process runs with root privileges,
and therefore any OS commands or programs may be affected.</p>
<p>Below are some real-world scenarios that illustrate some impacts of an attacker exploiting the vulnerability.</p>
<h4>Denial of service and data leaks</h4>
<p>In this scenario, the attack aims to disrupt the organization’s activities and profit from data leaks.</p>
<p>An attacker could, for example:</p>
<ul>
  <li>download the internal server’s data, most likely to sell it</li>
  <li>modify data, send malware</li>
  <li>stop services or exhaust resources (with fork bombs for example)</li>
</ul>
<p>This threat is particularly insidious if the attacked organization does not maintain a disaster recovery plan (DRP).</p>
<h4>Root privilege escalation and pivot</h4>
<p>In this scenario, the attacker can do everything described in the previous section. The difference is that the attacker also manages to elevate
their privileges to an administrative level and attacks other servers.</p>
<p>Here, the impact depends on how much the target company focuses on its Defense In Depth. For example, the entire infrastructure can be compromised
by a combination of OS injections and <strong>misconfiguration</strong> of:</p>
<ul>
  <li>Docker or Kubernetes clusters</li>
  <li>cloud services</li>
  <li>network firewalls and routing</li>
  <li>OS access control</li>
</ul>
<h2>How to fix it in Python Standard Library</h2>
<h3>Code examples</h3>
<p>The following code is vulnerable to argument injection because the CLI tool passes unsanitized input as arguments to the <code>find</code> command.
  <br>
  When this tool is invoked by an AI agent, an attacker who manipulates the agent can inject additional arguments such as <code>-exec</code> to
  execute arbitrary commands on the system.</p>
<h4>Noncompliant code example</h4>
<pre data-diff-id="1" data-diff-type="noncompliant">
import sys
import subprocess

filename = sys.argv[1]
result = subprocess.run(['find', '/tmp/images/', '-name', filename],
                        capture_output=True, text=True)  # Noncompliant
print(result.stdout)
</pre>
<h4>Compliant solution</h4>
<pre data-diff-id="1" data-diff-type="compliant">
import sys
import re
import subprocess

filename = sys.argv[1]

if not re.match(r'^[A-Za-z0-9_.-]+

## Instructions
1. Fix ONLY this issue with the smallest safe change.
2. Add or update a pytest test in `tests/` that fails on the old code and passes on your fix.
3. Run pytest to verify all tests pass.
4. Do NOT touch other issues or change the smoke tests.
5. Finish with a two-sentence summary of what changed and why it is safe.
, filename):
    print("Invalid filename", file=sys.stderr)
    sys.exit(1)

result = subprocess.run(['find', '/tmp/images/', '-name', filename],
                        capture_output=True, text=True)
print(result.stdout)
</pre>
<h3>How does this work?</h3>
<p>Allowing users to insert data in operating system commands generally creates more problems than it solves.</p>
<p>Anything that can be done via operating system commands can usually be done via a language’s native SDK.
  <br>
  Therefore, our suggestion is to avoid using OS commands in the first place.</p>
<p>When this is not possible, strict measures should be applied to ensure a secure implementation.</p>
<p>The proposed compliant solution validates the user-controlled input with a regular expression before passing it as an argument. This ensures the
value contains only harmless characters, preventing the injection of additional arguments such as <code>-exec</code> that could lead to arbitrary
command execution.</p>
<p>While an attacker might still control the value of the argument, they cannot inject new arguments or modify the command’s behavior in unintended
ways.</p>
<h2>Resources</h2>
<h3>Documentation</h3>
<ul>
  <li>OWASP - <a href="https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html">Input Validation Cheat Sheet</a></li>
  <li>GTFOBins - <a href="https://gtfobins.github.io/#+file-read">list of Unix binaries that can be used to bypass local security
  restrictions</a></li>
  <li>LOLBAS - <a href="https://lolbas-project.github.io/#">list of Windows binaries that can be used to bypass local security restrictions</a></li>
</ul>

## Instructions
1. Fix ONLY this issue with the smallest safe change.
2. Add or update a pytest test in `tests/` that fails on the old code and passes on your fix.
3. Run pytest to verify all tests pass.
4. Do NOT touch other issues or change the smoke tests.
5. Finish with a two-sentence summary of what changed and why it is safe.
