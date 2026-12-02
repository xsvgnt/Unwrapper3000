# Test fixtures

Each fixture is a **pair** of files with the same base name:

- `<name>.wrapped.sql` — the Oracle-wrapped input (as produced by `wrap` or `DBMS_DDL.WRAP`)
- `<name>.plain.sql` — the original, un-wrapped source that it should decode to

The unit tests iterate over every `*.wrapped.sql` here that has a matching
`*.plain.sql`, so the suite stays green while this folder is empty and grows as
pairs are added.

## Comparison / normalization

When comparing unwrapped output to `<name>.plain.sql`, the tests normalize ONLY:

1. line endings — CRLF (`\r\n`) and lone CR are converted to LF (`\n`);
2. trailing whitespace on each line is removed;
3. a single trailing newline at end-of-file is ignored.

Nothing else is normalized: casing, interior whitespace and the body text must
match exactly.

## Requested fixtures

Pairs covering these kinds and edge cases would be valuable (file extension of
the wrapped input does not matter — any text extension works):

- package **spec** (`.pks`) and package **body** (`.pkb`)
- standalone **procedure** (`.prc`) and **function** (`.fnc`)
- **type spec** (`.tps`) and **type body** (`.tpb`)
- a **large** package (tens of thousands of lines) — exercises the worker + viewer
- **non-ASCII** identifiers/strings — exercises UTF-8 decode and the windows-1252 fallback
- **CRLF** line endings in the wrapped file
- **multiple wrapped units** in one file (e.g. spec + body together)
- a file mixing **wrapped + non-wrapped** text — exercises the "dropped content" notice
- a **9i (or older) format** sample — exercises the "not supported" detection
- ideally samples wrapped by **different Oracle versions** (10g, 11g, 12c, 19c, 23ai)

Corrupt/truncated-Base64 and bad-hash cases are derived in the tests from valid
fixtures, so they do not need to be supplied.
