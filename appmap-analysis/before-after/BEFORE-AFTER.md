# Before and after each fix, as AppMap recorded it

For every fix shown in the video: the recorded behavior before it (the finding), the code change, and the
recorded behavior after it, on the `appmap-fix` branch. The `.html` versions are the same
diagrams as standalone pages. Recordings are in `../evidence/` (before) and `../fix-evidence/` (after).

## 1. Each tool call logs in again

**Before the fix:** Each tool call logs in again ([page](1-logins-before.html))

![Before the fix: Each tool call logs in again](1-logins-before.png)

**The fix:** Keep one client per credential

![The fix: Keep one client per credential](1-logins-fix.png)

**After the fix:** One login for three calls

![After the fix: One login for three calls](1-logins-after.png)

## 2. Pages from other websites can reach it

**Before the fix:** Pages from other websites can reach it ([page](2-any-website-before.html))

![Before the fix: Pages from other websites can reach it](2-any-website-before.png)

**The fix:** Check where a browser request comes from

![The fix: Check where a browser request comes from](2-any-website-fix.png)

**After the fix:** The other website is refused

![After the fix: The other website is refused](2-any-website-after.png)

## 3. A header can lift read-only

**Before the fix:** A header can lift read-only

![Before the fix: A header can lift read-only](3-readonly-before.png)

**The fix:** Headers can only narrow limits

![The fix: Headers can only narrow limits](3-readonly-fix.png)

**After the fix:** Read-only holds

![After the fix: Read-only holds](3-readonly-after.png)

## 4. Errors come back looking like data

**Before the fix:** Errors come back looking like data ([page](4-error-flag-before.html))

![Before the fix: Errors come back looking like data](4-error-flag-before.png)

**The fix:** Mark a failed call as an error

![The fix: Mark a failed call as an error](4-error-flag-fix.png)

**After the fix:** The error is flagged

![After the fix: The error is flagged](4-error-flag-after.png)

## 5. Successful calls aren't logged as done

**Before the fix:** Successful calls aren't logged as done ([page](5-completion-log-before.html))

![Before the fix: Successful calls aren't logged as done](5-completion-log-before.png)

**The fix:** Log the completion, then return

![The fix: Log the completion, then return](5-completion-log-fix.png)

**After the fix:** Success is logged

![After the fix: Success is logged](5-completion-log-after.png)
