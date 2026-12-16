# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through GitHub: on the repository page, open the **Security** tab and choose **Report a vulnerability**. Include the spec or command that shows the problem and what an attacker could do with it.

## What factframe does on your machine

factframe is meant to run locally, with your rights:

- it reads the files a spec cites (CSV, XLSX, brand kits, logos, fonts) and writes the exported files to the output folder;
- it downloads the online tables a spec cites (`"file": "https://…"`, Google Sheets links), with a 20-second timeout and a 20 MB limit;
- it renders the spec in a headless Chromium browser. The page only holds what factframe generates (texts are escaped, fonts and logos are embedded), so it loads nothing from the network;
- `factframe studio` serves its page on `127.0.0.1` only. It writes only the spec it was started with, and only for requests that carry the random token of its own page, so other web pages open in the same browser cannot change your files;
- the MCP server talks to one client over stdio. Do not expose it on a network: a client that can send specs can make factframe read local files and download URLs.

Only render specs you trust, as you would only run scripts you trust.

## Supported versions

Security fixes are made on the latest release.
