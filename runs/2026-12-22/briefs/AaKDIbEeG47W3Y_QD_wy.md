# Finding Fix Brief

## Finding Details
- **Rule**: pythonsecurity:S8701
- **File**: bad/brute.py
- **Line**: 21
- **Message**: Command Injection via command-line argument
- **Severity**: MAJOR

## Rule Description
<h2>Why is this an issue?</h2>
<p>Large Language Models (LLMs) attempt to get out of their diverse sandboxes to get their tasks done, sometimes in ways which could break unexpected
systems. In addition to that, malicious users can apply direct or indirect prompt injection techniques, prompting it to use special characters.</p>
<p>In agentic workflows, these LLMs orchestrate tasks by invoking external tools, including <strong>CLI programs</strong>. For this reason, providing
uncontrolled OS command access to an LLM via direct access to sensitive operations may turn out to be dangerous.</p>
<h3>What is the potential impact?</h3>
<p>An attacker exploiting an OS command injection vulnerability will be able to execute arbitrary commands on the underlying operating system.</p>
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
<p>The following code is vulnerable to command injection because the CLI tool constructs an OS command from its input arguments without proper
validation or sanitization.
  <br>
  When this tool is invoked by an AI agent, an attacker who manipulates the agent can execute arbitrary programs on the system.</p>
<h4>Noncompliant code example</h4>
<pre data-diff-id="1" data-diff-type="noncompliant">
import os
import sys

host = sys.argv[1]
os.system("ping -c 1 %s" % host)  # Noncompliant
</pre>
<h4>Compliant solution</h4>
<pre data-diff-id="1" data-diff-type="compliant">
import subprocess
import sys

host = sys.argv[1]
subprocess.run(["ping", "-c", "1", "--", host])
</pre>
<h3>How does this work?</h3>
<p>Allowing users to execute operating system commands generally creates more problems than it solves.</p>
<p>Anything that can be done via operating system commands can usually be done via a language’s native SDK.
  <br>
  Therefore, our first suggestion is to avoid using OS commands in the first place.
  <br>
  However, if the application requires running OS commands with user-controlled data, here are some security suggestions.</p>
<h4>Pre-Approved commands</h4>
<p>If the application aims to execute only a small number of OS commands (for example, <code>ls</code>, <code>pwd</code>, and <code>grep</code>), the
cleanest way to avoid this problem is to validate the input before using it in an OS command.</p>
<p>Create a list of authorized and secure commands that you want the application to be able to execute. Use absolute paths to avoid any ambiguity.
  <br>
  If a user input does not match an entry in this list, it should be rejected because it is considered unsafe.</p>
<p>Depending on the number of commands you want the application to support, the list can be either a regex string or any array type. If you use
regexes, choose simple regexes to avoid ReDOS attacks. For example, you can accept only a specific set of executables, by using
<code>^/bin/(ls|pwd|grep)$</code>.</p>
<p><strong>Important note</strong>: The application must do validation on the server side. Not on client-side front-ends.</p>
<h4>Neutralize special characters</h4>
<p>If the application is to execute complex commands that cannot be controlled thanks to pre-approved lists, the cleanest approach is to use special
sanitization components, such as <code>subprocess</code>.</p>
<p>The library helps you to get rid of common dangerous characters, such as:</p>
<ul>
  <li><code>&amp;</code></li>
  <li><code>|</code></li>
  <li><code>;</code></li>
  <li><code>$</code></li>
  <li><code>&gt;</code></li>
  <li><code>&lt;</code></li>
  <li><code>`</code></li>
  <li><code>\</code></li>
  <li><code>!</code></li>
</ul>
<p>If user input is to be included in the arguments of a command, the application must ensure that dangerous options or argument delimiters are
neutralized.
  <br>
  Argument delimiters count <code>'</code>, <code>-</code> and spaces.</p>
<p>For example, the <code>find</code> command from UNIX supports the dangerous argument <code>-exec</code>.
  <br>
  In this case, option processing can be terminated with a string containing <code>--</code> or with special options. For example, <code>git</code>
  supports <code>--end-of-options</code> <a href="https://github.blog/2019-11-03-highlights-from-git-2-24/#tidbits">since its version 2.24</a>.</p>
<p>In the example compliant code, using the <code>subprocess.run</code> function helps to prevent injection. When given a list of arguments and
without <code>shell=True</code>, it passes them directly to the OS process creation syscall, bypassing the shell entirely so that metacharacters have
no special meaning.</p>
<h4>Disable shell integration</h4>
<p>In most cases, command execution libraries propose two ways to execute external program: with or without shell integration.</p>
<p>When shell integration is allowed, an attacker with control over the command arguments can simply execute additional external programs using system
shell features. For example, on Unix, command pipelining (<code>|</code>) or string interpolation (<code>$()</code>, <code>&lt;()</code>, etc.) can be
used to break out of a command call.</p>
<p>Therefore, it is generally preferable to disable shell integration.</p>
<p>In the example compliant code, using the <code>subprocess</code> module’s functions is preferred over older alternatives such as the
<code>os</code> or <code>popen</code> modules. Indeed, <code>subprocess</code>, while still a dangerous library, disables the system shell’s syntax
interpretation by default.</p>
<h2>Resources</h2>
<h3>Documentation</h3>
<ul>
  <li>OWASP - <a href="https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html">OS Command Injection Defense
  Cheat Sheet</a></li>
  <li>GTFOBins - <a href="https://gtfobins.github.io/#+shell">list of Unix binaries that can be used to bypass local security restrictions</a></li>
  <li>LOLBAS - <a href="https://lolbas-project.github.io/#">list of Windows binaries that can be used to bypass local security restrictions</a></li>
  <li><a href="https://peps.python.org/pep-0324/">PEP 324 – subprocess - New process module</a></li>
</ul>

## Instructions
1. Fix ONLY this issue with the smallest safe change.
2. Add or update a pytest test in `tests/` that fails on the old code and passes on your fix.
3. Run pytest to verify all tests pass.
4. Do NOT touch other issues or change the smoke tests.
5. Finish with a two-sentence summary of what changed and why it is safe.
