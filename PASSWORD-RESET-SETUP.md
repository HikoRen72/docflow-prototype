# Starting DocFlow on each Windows computer

Do not double-click `index.html`; Chrome cannot run the PHP login or email
service directly. Instead, double-click **Start DocFlow.bat**. It starts the
local PHP server and opens Chrome. Leave the black server window open while
using DocFlow; close it when finished.

Each computer needs PHP 8.0 or newer. If PHP is not already on PATH, install
XAMPP once; the launcher automatically checks its default PHP location. No
hosted website or database is used. Each computer has its own local user and
document data, so changes are not shared between computers.

## 1. Configure account email addresses

Each computer needs real recipient email addresses in `accounts.php`. The
project owner should set these before sharing the project. Demo usernames and
the initial password (`1234`) are kept for this local prototype. The first
launch creates private account data at `..\docflow-private\users.json`,
outside the project folder. Passwords are stored as hashes.

## 2. Optional: enable password-reset email

Use a Gmail App Password for the sending account; do not use your normal Gmail
password. Google requires 2-Step Verification before an App Password can be
created. Keep it private: do not put it in `accounts.php`, `auth.php`,
`script.js`, or a shared project file. Gmail SMTP uses the internet to send
email; the app itself remains local.

Email setup is not required to sign in. If you want password-reset emails,
double-click **Configure DocFlow Email.bat** and enter the Gmail sender address
and its App Password. Windows encrypts and saves the password for that Windows
user only. Then close and restart DocFlow. The computer needs internet access
to send emails.

The reset token is random, stored only as a hash, expires after 45 minutes, and
is invalidated after use. Reset links use the local computer address, so open
the email link on the same computer while DocFlow is running. This is a local
prototype; do not expose the development server to the public internet.

## 3. Run a demo in GitHub Codespaces

Open this repository on GitHub, select **Code** > **Codespaces** > **Create
codespace on main**, and wait for setup to finish. The PHP server starts
automatically and opens the forwarded demo port. Copy the URL from the
**Ports** tab and share it with your lecturer. Port visibility is public, so
anyone with the URL can access the demo while the Codespace is running. Keep
the Codespace running during the demonstration.

The Codespace uses demo accounts (`staff1`, `committee1`, or `secretariat1`)
with password `1234`. Do not enter real or confidential information.
Working papers and meetings are saved in each visitor's browser, not shared
between visitors or devices. The Codespace needs to be running for the URL to
work, and GitHub Codespaces usage limits or charges may apply. Password-reset
emails are not configured for the demo.
