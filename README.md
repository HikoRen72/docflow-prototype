# DocFlow prototype

DocFlow is a browser-based prototype. It does not need PHP, XAMPP, a database,
or an email account.

**Live system:** [Open DocFlow](https://hikoren72.github.io/docflow-prototype/)

## Run on Windows

1. Double-click **Start DocFlow.bat**.
2. Keep the PowerShell window open while using the app; close it to stop DocFlow.
3. Sign in with any of `staff1`, `staff2`, `committee1`, `committee2`,
   `secretariat1`, or `secretariat2`, using password `1234`.

The launcher uses Windows PowerShell to serve the static files locally. Papers,
meetings, demo passwords, and uploaded documents are saved in that browser on
that computer; they are not shared with other people or devices. Use the
password-reset page to change a demo password in the current browser.

## Demo-only notice

This app keeps its data in browser storage and does not provide real account
security, shared storage, or email. Do not use real or confidential information.
For a multi-user production system, it needs a secure hosted backend and proper
authentication.

## GitHub Codespaces

Open the forwarded **DocFlow Demo** port after the Codespace starts. Each
visitor's data remains in their own browser and is not shared with other
visitors.
