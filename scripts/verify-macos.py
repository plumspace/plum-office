#!/usr/bin/env python3
"""Offline release checks for the Plum Office macOS preview ZIP, from this checkout.

    python scripts/verify-macos.py dist/Plum-Office-mac-universal.zip
    python scripts/test-macos.py dist/Plum-Office-mac-universal.zip

Python 3.11+, standard library only. Never extract or launch the supplied files.
These are structural and source consistency checks. Only macOS can give the
release its final codesign, Gatekeeper and native first-run checks. This profile
is for the ad hoc preview. A Developer ID release needs a new signing policy.
"""

import hashlib
import json
import plistlib
import re
import stat
import struct
import sys
import unicodedata
import zipfile
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CONTENTS = "Plum Office.app/Contents/"
WEB = CONTENTS + "Resources/Web/"
NOTICES = CONTENTS + "Resources/Notices/"
ICON = CONTENTS + "Resources/PlumOffice.icns"
INFO = CONTENTS + "Info.plist"
SEAL = CONTENTS + "_CodeSignature/CodeResources"
MAIN = CONTENTS + "MacOS/PlumOffice"
HELPER = CONTENTS + "Helpers/PlumBridge"
BROWSER = "Plum Office Web.html"
GUIDE = "Start Here.txt"
MIB = 1024 * 1024
MAX_BYTES = 96 * MIB
TARGET = (14, 0)
X64, ARM64 = 0x01000007, 0x0100000C
ARCH = {X64: "x86_64", ARM64: "arm64"}


class Invalid(ValueError):
    """A fixed, path-independent diagnostic suitable for CI output."""


def require(ok, reason):
    if not ok:
        raise Invalid(reason)


class Assets(HTMLParser):
    """Read only actual tags, ignoring HTML text inside bundled inline scripts."""

    def __init__(self, html):
        super().__init__()
        self.paths = []
        self.scripts = 0
        self.feed(html.decode("utf-8-sig"))
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.scripts += 1
        for name, value in attrs:
            if name == "src" or (tag == "link" and name == "href"):
                self.paths.append(value or "")


def reviewed_files():
    # Same index-driven web assets as host/package-assets.ps1. Resolve only
    # trusted checkout paths, never a filename supplied by the ZIP.
    page = (ROOT / "index.html").read_bytes()
    paths = set(Assets(page).paths)
    require({"brand.ico", "office.js", "office.css", "connections.js", "connections.css"} <= paths,
            "reviewed application entry points missing")
    files = {WEB + "index.html": page}
    for name in paths:
        require(re.fullmatch(r"brand\.ico|[a-z][a-z0-9-]*\.(css|js)", name)
                and not re.search(r"(^|-)(test|debug|preview|fixture)(-|\.)", name),
                "unexpected application dependency")
        files[WEB + name] = (ROOT / name).read_bytes()
    fonts = {"pretendard"}
    for name in paths:
        if not name.endswith(".css"):
            continue
        css = files[WEB + name].decode("utf-8")
        for url in re.findall(r'''url\(\s*["']?([^"')]+)["']?\s*\)''', css, re.I):
            if url == "fonts/instrument.woff2":
                fonts.add("instrument")
            require(url.startswith("data:") or url in paths
                    or url in {"fonts/pretendard.woff2", "fonts/instrument.woff2"},
                    "unexpected CSS dependency")
    for font in fonts:
        name = font + ".woff2"
        files[WEB + "fonts/" + name] = (ROOT / "fonts" / name).read_bytes()
        license_name = font + "-license.txt"
        files[NOTICES + license_name] = (ROOT / "fonts" / license_name).read_bytes()
    for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
        files[NOTICES + name] = (ROOT / name).read_bytes()
    return files


def check_entries(archive, expected):
    require(0 < len(archive.filelist) <= 200 and not archive.comment, "unexpected ZIP structure")
    folders = {name[:i] for name in expected for i, ch in enumerate(name) if ch == "/"}
    seen = set()
    total = 0
    for entry in archive.infolist():
        raw = entry.orig_filename
        name = raw.removesuffix("/")
        require(raw == entry.filename and "\\" not in raw and ":" not in raw
                and all(part and not part.startswith(".") and part[-1] not in ". "
                        for part in name.split("/")), "unsafe ZIP path")
        key = unicodedata.normalize("NFC", name).casefold()
        require(key not in seen, "duplicate ZIP path")
        seen.add(key)
        require(name in (folders if entry.is_dir() else expected), "unlisted ZIP entry")
        require(entry.create_system == 3 and not entry.comment and not entry.extra
                and entry.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                and not entry.flag_bits & ~0x808, "unsupported ZIP metadata")
        mode = entry.external_attr >> 16
        if entry.is_dir():
            require(mode == (stat.S_IFDIR | 0o755) and entry.file_size == 0, "unsafe ZIP directory")
        else:
            wanted = 0o755 if name in (MAIN, HELPER) else 0o644
            require(mode == (stat.S_IFREG | wanted) and not entry.external_attr & 0x10,
                    "invalid ZIP file type or permissions")
            total += entry.file_size
            require(0 < entry.file_size <= 48 * MIB and total <= MAX_BYTES, "invalid ZIP size")
    require(expected <= set(archive.namelist()), "required ZIP entry missing")


def check_plist(data):
    info = plistlib.loads(data)
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"].split("-")[0]
    require(isinstance(info, dict)
            and info.get("CFBundlePackageType") == "APPL"
            and info.get("CFBundleExecutable") == "PlumOffice"
            and info.get("CFBundleIdentifier") == "org.plumoffice.desktop"
            and info.get("CFBundleIconFile") in ("PlumOffice.icns", "PlumOffice"),
            "incorrect application identity or icon")
    require(info.get("CFBundleShortVersionString") == version
            and re.fullmatch(r"[0-9]+(\.[0-9]+){2}", version)
            and re.fullmatch(r"[0-9]+(\.[0-9]+){0,2}", info.get("CFBundleVersion", ""))
            and info.get("LSMinimumSystemVersion") == ".".join(map(str, TARGET)),
            "incorrect app or macOS version")


def check_icon(data):
    magic, length = struct.unpack_from(">4sI", data)
    require(magic == b"icns" and length == len(data), "invalid app icon")
    offset = 8
    large = False
    while offset < length:
        kind, size = struct.unpack_from(">4sI", data, offset)
        require(size > 8 and offset + size <= length, "invalid icon entry")
        large |= kind in (b"ic07", b"ic08", b"ic09", b"ic10", b"ic13", b"ic14")
        offset += size
    require(large, "missing high-resolution app icon")


def check_signature_metadata(data):
    # Presence and bounds only, per XNU kern/cs_blobs.h. Do not infer signer
    # trust, integrity or notarization from LC_CODE_SIGNATURE or these flags.
    magic, length, count = struct.unpack_from(">III", data)
    require(magic == 0xFADE0CC0 and 12 + count * 8 <= length <= len(data),
            "invalid embedded signature container")
    for n in range(count):
        slot, offset = struct.unpack_from(">II", data, 12 + n * 8)
        if slot == 0:
            require(12 + count * 8 <= offset and offset + 16 <= length,
                    "invalid signature directory position")
            kind, size, _, flags = struct.unpack_from(">IIII", data, offset)
            require(kind == 0xFADE0C02 and 44 <= size <= length - offset and flags & 2,
                    "expected ad hoc preview signature metadata")
            return
    raise Invalid("missing signature directory")


def load_string(command, start):
    offset = struct.unpack_from("<I", command, 8)[0]
    require(start <= offset < len(command), "invalid Mach-O string offset")
    value, nul, _ = bytes(command[offset:]).partition(b"\x00")
    require(value and nul and b".." not in value.split(b"/"), "unsafe Mach-O path")
    return value


def check_ivars(command, data, cpu):
    # The first pointer of every Objective-C object is isa. An ivar offset
    # below it means the cross build used an incomplete root class layout, and
    # the app would overwrite isa as soon as it stores that ivar. Clang emits
    # each offset as 64 bits on x86_64 and 32 bits on arm64.
    code, width = ("Q", 8) if cpu == X64 else ("I", 4)
    for n in range(struct.unpack_from("<I", command, 64)[0]):
        name, _, _, size, start = struct.unpack_from("<16s16sQQI", command, 72 + 80 * n)
        if name.rstrip(b"\0") == b"__objc_ivar":
            require(size and size % width == 0 and start + size <= len(data), "invalid ivar table")
            offsets = struct.unpack_from("<%d%s" % (size // width, code), data, start)
            require(min(offsets) >= 8, "ivar overlaps the object header")
            return True
    return False


def check_slice(data, cpu, subtype, gui):
    # Layouts and load commands from Apple's XNU mach-o/loader.h.
    magic, arch, sub, kind, count, size, flags, _ = struct.unpack_from("<8I", data)
    require((magic, arch, sub, kind) == (0xFEEDFACF, cpu, subtype, 2), "incorrect Mach-O header")
    require(flags & 0x200000 and flags & 4, "expected position-independent executable")
    offset, end = 32, 32 + size
    require(0 < count <= 512 and end <= len(data), "invalid load command table")
    segments, links = {}, set()
    entry = signature = deployment = loader = uuid = None
    ivars = False
    for _ in range(count):
        require(offset + 8 <= end, "truncated load command")
        code, length = struct.unpack_from("<II", data, offset)
        require(length >= 8 and length % 8 == 0 and offset + length <= end,
                "incorrect load command size")
        command = data[offset:offset + length]
        offset += length
        if code == 0x19:  # LC_SEGMENT_64
            name, address, vmsize, start, amount, _, prot, sections = struct.unpack_from(
                "<16sQQQQIII", command, 8)
            name = name.rstrip(b"\0")
            require(name not in segments and length == 72 + sections * 80
                    and start + amount <= len(data) and amount <= vmsize, "invalid Mach-O segment")
            segments[name] = (address, start, start + amount, prot)
            ivars |= check_ivars(command, data, cpu)
        elif code == 0x1B:  # LC_UUID
            require(uuid is None and length == 24 and any(command[8:]), "invalid UUID command")
            uuid = bytes(command[8:])
        elif code == 0x32:  # LC_BUILD_VERSION
            platform, minimum, sdk, tools = struct.unpack_from("<4I", command, 8)
            require(deployment is None and platform == 1
                    and length == 24 + 8 * tools, "incorrect Apple target platform or SDK")
            require(minimum and minimum <= (TARGET[0] << 16 | TARGET[1] << 8),
                    "unsupported minimum macOS version")
            require(sdk >= minimum, "SDK precedes the deployment target")
            deployment = minimum
        elif code in (0x24, 0x25, 0x2F, 0x30):
            raise Invalid("unexpected legacy or non-macOS deployment command")
        elif code == 0x80000028:  # LC_MAIN
            require(entry is None and length == 24, "invalid entry command")
            entry = (False, struct.unpack_from("<Q", command, 8)[0])
        elif code == 0x5:  # The Go x86_64 linker uses LC_UNIXTHREAD with x86_THREAD_STATE64.
            require(entry is None and cpu == X64 and length == 184
                    and struct.unpack_from("<II", command, 8) == (4, 42), "invalid thread command")
            entry = (True, struct.unpack_from("<Q", command, 144)[0])
        elif code == 0xE:  # LC_LOAD_DYLINKER
            require(loader is None, "duplicate dynamic loader")
            loader = load_string(command, 12)
        elif code in (0xC, 0x80000018, 0x8000001F, 0x20, 0x80000023):
            library = load_string(command, 24)
            require(library.startswith((b"/usr/lib/", b"/System/Library/Frameworks/")),
                    "unexpected non-system dependency")
            if code == 0xC:
                links.add(library.rsplit(b"/", 1)[-1])
        elif code in (0x8000001C, 0x27):  # LC_RPATH and LC_DYLD_ENVIRONMENT
            raise Invalid("unexpected loader overrides")
        elif code == 0x1D:  # LC_CODE_SIGNATURE
            require(signature is None and length == 16, "invalid signature load command")
            signature = struct.unpack_from("<II", command, 8)

    require(offset == end, "unused bytes in load command table")
    require(deployment, "missing minimum macOS version")
    require(uuid, "missing executable UUID")
    require(loader == b"/usr/lib/dyld" and b"libSystem.B.dylib" in links, "missing system loader")
    require(not gui or {b"AppKit", b"WebKit"} <= links, "missing native UI framework")
    require(not gui or ivars, "missing Objective-C ivar table")
    require(entry and signature and {b"__TEXT", b"__LINKEDIT"} <= segments.keys(),
            "incomplete Mach-O executable")
    address, start, stop, protection = segments[b"__TEXT"]
    pc = entry[1] - address if entry[0] else entry[1]
    require(start == 0 and end <= pc < stop and protection == 5, "entry outside executable text")
    _, lower, upper, _ = segments[b"__LINKEDIT"]
    position, amount = signature
    require(stop <= lower <= position and 12 <= amount <= upper - position,
            "signature outside link-edit segment")
    check_signature_metadata(data[position:position + amount])


def check_binary(data, gui):
    # This package uses a big-endian fat_header and two 32-bit fat_arch records.
    require(struct.unpack_from(">II", data) == (0xCAFEBABE, 2), "expected universal binary")
    spans = []
    seen = set()
    for n in range(2):
        cpu, sub, start, size, align = struct.unpack_from(">5I", data, 8 + 20 * n)
        require(cpu in ARCH and cpu not in seen and (sub & 0xFFFFFF) == (3 if cpu == X64 else 0),
                "wrong or duplicate CPU architecture")
        seen.add(cpu)
        require(12 <= align <= 26 and not start % (1 << align)
                and start >= 48 and size >= 32 and start + size <= len(data),
                "invalid universal slice alignment or size")
        spans.append((start, start + size, cpu, sub))
    spans.sort()
    require(spans[0][1] <= spans[1][0], "overlapping universal slices")
    for start, end, cpu, sub in spans:
        try:
            check_slice(memoryview(data)[start:end], cpu, sub, gui)
        except Invalid as exc:
            raise Invalid(("app " if gui else "bridge ") + ARCH[cpu] + " - " + str(exc)) from None


def check_resources(files):
    seal = plistlib.loads(files[SEAL])
    entries = seal.get("files2") if isinstance(seal, dict) else None
    require(isinstance(entries, dict) and entries, "missing resource manifest")
    for path, content in files.items():
        if path.startswith(CONTENTS + "Resources/"):
            item = entries.get(path.removeprefix(CONTENTS))
            require(isinstance(item, dict) and item.get("hash2") == hashlib.sha256(content).digest(),
                    "resource manifest mismatch")


def check_files(files, reviewed):
    # A build without trimmed source paths can expose the builder's home
    # directory in the executable, even when all archive names look clean.
    for data in files.values():
        require(b"/users/" not in data.replace(b"\\", b"/").lower(),
                "local user path in package")
    check_plist(files[INFO])
    check_icon(files[ICON])
    require(all(files[path] == data for path, data in reviewed.items()),
            "application assets differ from reviewed sources")
    require(b"The Go Authors" in files[NOTICES + "Go-LICENSE.txt"], "missing Go license")
    guide = files[GUIDE].decode("utf-8-sig")
    require("Plum Office" in guide and "macOS" in guide, "missing start instructions")
    browser = Assets(files[BROWSER])
    require(browser.scripts > 0 and all(url.startswith("data:") for url in browser.paths),
            "incomplete standalone web app")
    check_binary(files[MAIN], True)
    check_binary(files[HELPER], False)
    check_resources(files)


def verify(source):
    """Check an archive on disk or a seekable in-memory test stream."""
    reviewed = reviewed_files()
    expected = set(reviewed) | {NOTICES + "Go-LICENSE.txt", ICON, INFO, MAIN, HELPER, SEAL, BROWSER, GUIDE}
    with zipfile.ZipFile(source) as archive:
        check_entries(archive, expected)
        # Reading all entries also checks local filenames, compressed data and CRCs.
        files = {}
        for entry in archive.infolist():
            content = archive.read(entry)
            require(len(content) == entry.file_size, "truncated ZIP member")
            if not entry.is_dir():
                files[entry.filename] = content
    check_files(files, reviewed)
    return len(files)


def main():
    if len(sys.argv) != 2:
        print("Usage: python scripts/verify-macos.py <ZIP>", file=sys.stderr)
        return 2
    try:
        archive = Path(sys.argv[1])
        require(archive.is_file() and 0 < archive.stat().st_size <= MAX_BYTES, "missing or oversized ZIP")
        count = verify(archive)
    except Invalid as exc:
        print("macOS ZIP check failed -", exc, file=sys.stderr)
        return 1
    except Exception:
        # Do not print usernames, absolute paths or untrusted archive names in CI.
        print("macOS ZIP check failed - unreadable or malformed data", file=sys.stderr)
        return 1
    print(f"macOS preview ZIP checked ({count} files, x86_64 + arm64 app and bridge).")
    print("Static checks only. Signer trust, notarization and native startup have not been tested.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
