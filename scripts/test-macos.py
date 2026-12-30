#!/usr/bin/env python3
"""Run negative release checks on in-memory copies of a known-good preview ZIP."""

import contextlib
import copy
import io
import plistlib
import runpy
import stat
import struct
import sys
import zipfile
from pathlib import Path
from unittest.mock import patch


checks = runpy.run_path(str(Path(__file__).with_name("verify-macos.py")))
MAIN, HELPER, INFO, WEB, SEAL, BROWSER = (
    checks[key] for key in ("MAIN", "HELPER", "INFO", "WEB", "SEAL", "BROWSER")
)


def must_fail(diagnostic, function, *args):
    try:
        function(*args)
    except checks["Invalid"] as exc:
        if diagnostic in str(exc):
            return
        raise AssertionError("unexpected rejection for " + diagnostic) from None
    raise AssertionError("accepted damaged input for " + diagnostic)


def archive_checks(source):
    # Repack once per test, recalculating the CRC. A change must be rejected
    # by the intended check even when normal ZIP decompression succeeds.
    with zipfile.ZipFile(source) as archive:
        entries = [(info, archive.read(info)) for info in archive.infolist()]
    files = {item.filename: value for item, value in entries}

    def mutate(target, reason, *, mode=None, rename=None, content=None, drop=False):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as output:
            for item, value in entries:
                entry = copy.copy(item)
                if item.filename == target:
                    if drop:
                        continue
                    if mode is not None:
                        entry.external_attr = mode << 16
                    if rename:
                        entry.filename = rename
                    if content is not None:
                        value = content
                entry.compress_type = zipfile.ZIP_STORED
                output.writestr(entry, value)
        must_fail(reason, checks["verify"], data)

    mutate(MAIN, "permissions", mode=stat.S_IFREG | 0o644)
    mutate(HELPER, "permissions", mode=stat.S_IFLNK | 0o755)
    mutate(INFO, "permissions", mode=stat.S_IFREG | 0o666)
    mutate(HELPER, "entry missing", drop=True)
    mutate(INFO, "unsafe ZIP path", rename="a/../b")
    mutate(INFO, "unsafe ZIP path", rename="/tmp/a")
    mutate(INFO, "unlisted ZIP entry", rename="private.txt")
    name1, name2 = [name for name in files if name in (INFO, MAIN)]
    mutate(name2, "duplicate ZIP path", rename=name1.swapcase())
    mutate(WEB + "office.js", "application assets", content=b"/* stale */")
    mutate(BROWSER, "local user path", content=b"<script>/* /Users/placeholder */</script>")
    mutate(BROWSER, "standalone", content=b'<script src="office.js"></script>')
    mutate(SEAL, "resource manifest", content=plistlib.dumps({"files2": {}}))
    for key, value, reason in [
        ("CFBundleExecutable", "Incorrect", "identity"),
        ("CFBundleVersion", "1.0.0.4", "version"),
        ("LSMinimumSystemVersion", "99.0", "version"),
    ]:
        info = plistlib.loads(files[INFO])
        info[key] = value
        mutate(INFO, reason, content=plistlib.dumps(info))
    return files


def command_offset(blob, start, wanted):
    offset = start + 32
    for _ in range(struct.unpack_from("<I", blob, start + 16)[0]):
        code, length = struct.unpack_from("<II", blob, offset)
        if code == wanted:
            return offset
        offset += length
    raise AssertionError("missing expected command in baseline")


def ivar_offset(blob, start):
    offset = start + 32
    for _ in range(struct.unpack_from("<I", blob, start + 16)[0]):
        code, length = struct.unpack_from("<II", blob, offset)
        if code == 0x19:
            for n in range(struct.unpack_from("<I", blob, offset + 64)[0]):
                section = offset + 72 + 80 * n
                if blob[section:section + 16].rstrip(b"\0") == b"__objc_ivar":
                    return start + struct.unpack_from("<I", blob, section + 48)[0]
        offset += length
    raise AssertionError("missing ivar table in baseline")


def binary_checks(blob, gui):
    def corrupt(reason, offset, value, fmt="<I"):
        changed = bytearray(blob)
        struct.pack_into(fmt, changed, offset, value)
        must_fail(reason, checks["check_binary"], changed, gui)

    corrupt("universal binary", 4, 1, ">I")
    corrupt("alignment or size", 16, 1, ">I")
    corrupt("CPU architecture", 28, struct.unpack_from(">I", blob, 8)[0], ">I")
    for offset in (16, 36):
        start = struct.unpack_from(">I", blob, offset)[0]
        corrupt("Mach-O header", start + 4, 0)
        corrupt("load command size", start + 36, 0)
        platform = command_offset(blob, start, 0x32)
        corrupt("Apple target", platform + 8, 2)
        corrupt("minimum macOS", platform + 12, 15 << 16)
        linker = command_offset(blob, start, 0xE)
        path_offset = struct.unpack_from("<I", blob, linker + 8)[0]
        corrupt("system loader", linker + path_offset, 0x41414141)
        signature = command_offset(blob, start, 0x1D)
        corrupt("outside link-edit", signature + 8, 0)
        corrupt("incomplete Mach-O", signature, 0)
        if gui:
            corrupt("ivar overlaps", ivar_offset(blob, start), 0)


def main():
    if len(sys.argv) != 2:
        print("Usage: python scripts/test-macos.py <ZIP>", file=sys.stderr)
        return 2
    source = Path(sys.argv[1])
    try:
        if checks["main"]():
            return 1
        files = archive_checks(source)
        binary_checks(files[MAIN], True)
        binary_checks(files[HELPER], False)
        stderr = io.StringIO()
        with patch.object(sys, "argv", ["verify-macos.py", "private-test-name/missing.zip"]), \
                contextlib.redirect_stderr(stderr):
            if checks["main"]() != 1 or "private-test-name" in stderr.getvalue():
                raise AssertionError("unredacted path or invalid exit code")
    except AssertionError as exc:
        print("Regression failed -", exc, file=sys.stderr)
        return 1
    except Exception:
        print("Unexpected regression test error.", file=sys.stderr)
        return 1
    print("macOS archive, permissions, app resources and both architectures passed damage tests.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
