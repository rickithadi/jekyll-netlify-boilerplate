---
layout: post
title: " Session Fixation and IDOR: A Two-Bug Case Study"
meta_description: " A session-fixation flaw that hijacked logged-in accounts
  without a password, and an IDOR that escalated to unauthenticated exposure of
  names, phones, and addresses — two classic web bugs, explained and fixed."
author: hadi_rickit
date: 2026-12-13 12:10:07
intro_paragraph: |
  
  ## TL;DR

  I found two vulnerabilities in a strata management platform used by Australian
  property owners and professional strata managers:

  1. **Session fixation** (CWE-384): an attacker could hijack a logged-in
     account without the victim's password.
  2. **IDOR exposing personal data** (CWE-639): anyone could enumerate other
     users' names, emails, phone numbers and addresses via sequential IDs. On
     re-testing months later, this no longer even required a login.

  Getting to a fix took months and a few tries (email, a web form, LinkedIn),
  but it ended the right way: the vendor read the report, fixed both issues
  overnight, and invited me back to re-test.
---
## The Target

The platform manages strata schemes: units, owners, levies, financial records,
committee minutes, documents. That means the data behind its login page
includes trust account financials and the personal details of residents,
landlords, and commercial strata managers at established
real-estate agencies.

Access model: a free trial account, created in minutes, gets you into the same
application the professionals use.

I will not name the vendor in this article. Both findings are fixed and
verified, and the point here is the bugs and the fix, not a pile-on.

## Finding 1: Session Fixation (CWE-384)

**CVSS 3.1: 6.8** (`AV:N/AC:M/PR:N/UI:R/S:U/C:H/I:H/A:N`)

The application is a classic Java Servlet stack. Sessions were identified by a
`JSESSIONID` cookie, and two properties made it exploitable:

1. **The session ID did not rotate on authentication.** The identifier issued
   to an anonymous visitor was the same identifier used after login.
2. **The server accepted session IDs from the URL** (`;jsessionid=...`),
   letting an attacker "pre-load" a session into a victim's browser.

The attack:

```bash
# Step 1 — attacker visits the login page and captures the issued session ID
curl -skI https://<target>/users/login.jsp | grep -i set-cookie
# Set-Cookie: JSESSIONID=A1B2C3D4E5F6...; Domain=.<target>; Path=/

# Step 2 — attacker confirms the session is unauthenticated
curl -sk -b "JSESSIONID=A1B2C3D4E5F6..." "https://<sub>.<target>/corp/" \
  -o /dev/null -w "%{http_code}"
# → 302 (redirected to login — blocked, as expected)
```

The attacker then sends the victim a link to the real domain, with a valid
certificate:

```
https://<target>/users/login.jsp;jsessionid=A1B2C3D4E5F6...
```

The victim sees their normal login page, logs in, and the server upgrades the
attacker's session instead of issuing a new one:

```bash
# Step 3 — after the victim logs in, the same session ID now returns 200
curl -sk -b "JSESSIONID=A1B2C3D4E5F6..." "https://<sub>.<target>/corp/" \
  -o /dev/null -w "%{http_code}"
# → 200 (full dashboard: units, people, accounts, documents, admin)
```

No password theft, no phishing clone, no exploit code. Just a session ID the
server forgot to replace, and a URL rewriting feature left switched on.

**Fix:** rotate the session on login (`request.changeSessionId()` or
invalidate + recreate), set `<tracking-mode>COOKIE</tracking-mode>`, and set
`Secure`/`HttpOnly` on the cookie. Classic OWASP Session Management cheatsheet
material. None of it exotic.

## Finding 2: IDOR Exposing User PII (CWE-639)

**CVSS 3.1: 7.5 (initial) → ~8.2 (after re-verification)**

The registration completion page accepted a numeric user ID:

```
/users/register2.jsp?id=19116
```

The ID was a sequential integer, and the page rendered the referenced user's
record: first name, last name, mobile number, email, address. There was no
ownership check: your session could request anyone's record.

```bash
for id in $(seq 19100 19125); do
  email=$(curl -sk -b "JSESSIONID=$SESSION" \
    "https://<target>/users/register2.jsp?id=$id" |
    grep -oP '[\w.+-]+@[\w-]+\.[\w.]+' | head -1)
  [ -n "$email" ] && echo "$id,$email"
done
```

I confirmed **26 exposed records** in a short range, including business-domain
addresses belonging to strata managers at major real-estate agencies. A longer
loop enumerates the whole user base.

**The re-test surprise:** when I re-verified months later, the page returned
the same data to a **brand-new session that had never logged in**. The
authentication requirement had silently disappeared. A vulnerability I'd
reported as "authenticated IDOR" had become "unauthenticated PII enumeration".
Severity up, effort down.

**Fix:** object-level authorisation on every `id=` handler, unpredictable
identifiers (UUIDs), and per-session rate limiting. Verify every sibling
endpoint too. The pattern usually repeats.

## The Disclosure

I reported both findings by email in early July. When that went quiet, I
re-verified and found the IDOR had gotten worse, not better: it no longer
needed a login at all. I sent a follow-up with a response deadline, then tried
the vendor's web form and a LinkedIn message to a director.

The vendor's first response came a few weeks later. I sent the full technical
reports, and it turned out they had already been investigating from my earlier
messages. Their team deployed both fixes overnight and invited me to re-test. I
confirmed both were closed the next day.

## What the Vendor Did Right

Full credit to the vendor's team for the fast fix: they turned both issues
around overnight and invited me to re-test.

Fair is fair. Between July and October, something changed:

- `Secure` and `HttpOnly` flags appeared on the session cookie.
- URL-based session IDs were rejected (consistent with `tracking-mode: COOKIE`).
- The server version banner stopped leaking an end-of-life Tomcat version.
  (Documented in my July report; I didn't retain the raw July header capture,
  so this one is report-account rather than stored-evidence.)

So someone read *something*.

One caveat, because precision matters: the core fix (rotating the session ID
at login) is only observable with an authenticated account, which I no longer
had. The evidence above shows real remediation work; it doesn't prove the
rotation fix shipped. That's exactly the kind of verification a vendor should
be able to confirm to a reporter in one sentence.

## Lessons for Vendors (especially AU SMBs)

1. **Publish a `security.txt`** at `/.well-known/security.txt`. Costs ten
   minutes. The target had none.
2. **Have a vulnerability disclosure policy (VDP)** with a monitored inbox and
   a stated response SLA. "info@" with no owner is not a VDP.
3. **Treat researcher email as an incident, not support mail.** The partial
   session fixes showed someone had seen my report, but nobody routed it to a
   security owner.
4. **Know your NDB obligations.** Under the Notifiable Data Breaches scheme
   (Privacy Act 1988), unauth PII exposure of this kind is exactly the scenario
   the OAIC cares about. Fixing quietly is cheaper than notifying loudly.

## Lessons for Researchers

1. **Disclose unconditionally.** The report is free, full stop. Deadlines and
   regulator escalation must never be conditional on payment. That line
   separates responsible disclosure from extortion.
2. **Re-verify before escalating.** The re-test changed the severity and gave
   me accurate language ("now unauthenticated") that mattered for the regulator
   complaint.
3. **Evidence discipline.** I stored only what I needed to prove impact. When
   it came time to write a complaint, the accuracy of my claims was limited by
   what I'd captured. That honesty is worth more than inflated impact.
4. **Document the chronology.** Every email, every form, every DM. Regulators
   want the ladder of attempts, not just the final complaint.
5. **If you can't phone (overseas researchers), use every written channel:**
   web forms, LinkedIn, social DMs, registered post. Signature-on-delivery
   post is underrated. It's hard to ignore and easy to prove.

## What I'd Do Differently

- Send the first disclosure to *multiple* addresses on day one, not one.
- Write the re-verification plan *before* the first email, so follow-ups ship
  with fresh data automatically.
- Skip the temptation to sit on findings hoping for a bounty. There's no
  market for SMB web bugs. The value is in the advisory, the process, and the
  fix.

## Conclusion

When the vendor finally replied, it turned out they had been working from my
earlier messages all along. While I was drafting escalations, they were
deploying fixes. My re-test confirmed both were closed: every unauthenticated
request now redirects to login and ignores the `id` parameter, the confirmation
and mobile pages covered too, and the session-rotation fix matched every signal
I could observe from outside.

Full credit to their team. Two classic web bugs, fixed overnight, with an
invitation to re-verify. That's exactly how a vendor should respond.

---

*All identifying data in this article is redacted or replaced with
placeholders. No personal information of affected individuals is published.
Proof-of-concept values (`A1B2C3D4E5F6...`) are examples, not live sessions.*
