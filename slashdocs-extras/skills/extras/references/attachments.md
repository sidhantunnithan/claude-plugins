# Attaching large files

A document is one HTML file, so do not embed large files (archives, logs,
datasets, recordings, binaries) in it. Upload them to slashdocs-files and link
them instead. The upload script is `scripts/attach.sh` in this skill's folder
(SKILL.md gives its full path):

```bash
sh <skill dir>/scripts/attach.sh report-logs.tar.gz   # prints the download URL
sh <skill dir>/scripts/attach.sh capture.pcap 30      # same, but expires in 30 days
```

- Link the printed URL in the doc with the file name and size in the link text,
  e.g. `<a href="URL">report-logs.tar.gz (180 MB)</a>`.
- The printed URL (`<server>/d/<id>/<name>`) is a page that redirects in a
  browser only; `curl` gets HTML. For a raw download (curl, scripts, checking a
  hash), use `<server>/downloadFile?id=<id>`.
- Files are kept until deleted unless you pass an expiry in days. Links are
  unguessable but work for anyone who can reach the server and has them.
- The key can only upload: it cannot list, download or delete files. Never
  print or paste it. To delete a file, ask the user to do it in the server's
  admin UI.
- If the script reports a missing setting, ask the user to create
  `~/.config/slashdocs/files.env` (mode 600) with two lines,
  `SLASHDOCS_FILES_URL=<server URL>` and `SLASHDOCS_FILES_KEY=<key>`.
  Do not ask for the key itself.
