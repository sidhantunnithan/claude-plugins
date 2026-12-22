---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

fetch.py pulls our model files, takes a while and just sits there printing nothing useful. add proper logging / progress to it. other scripts do OUT=$(python fetch.py URL DEST) so don't break that

Input files: fetch.py
