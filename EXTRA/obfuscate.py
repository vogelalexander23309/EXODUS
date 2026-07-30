#!/usr/bin/env python3
"""
5-pass JS obfuscation using javascript-obfuscator.

Requirements:
    npm install -g javascript-obfuscator

Usage:
    python obfuscate.py input.js [output.js]
"""

import sys
import os
import subprocess
import tempfile
import shutil

# Pass 1: full obfuscation. Passes 2-6: only rename identifiers (safe, no runtime conflicts).
PASS_FULL = {
    "compact": "true",
    "control-flow-flattening": "false",
    "dead-code-injection": "true",
    "dead-code-injection-threshold": "0.1",
    "identifier-names-generator": "hexadecimal",
    "rename-globals": "true",
    "rename-properties": "false",
    "split-strings": "true",
    "split-strings-chunk-length": "5",
    "string-array": "true",
    "string-array-encoding": "base64",
    "string-array-threshold": "0.75",
    "transform-object-keys": "true",
    "unicode-escape-sequence": "false",
    "self-defending": "false",
}

PASS_LIGHT = {
    "compact": "true",
    "control-flow-flattening": "false",
    "dead-code-injection": "false",
    "identifier-names-generator": "hexadecimal",
    "rename-globals": "false",
    "rename-properties": "false",
    "string-array": "false",
    "string-array-encoding": "none",
    "unicode-escape-sequence": "false",
    "self-defending": "false",
    "split-strings": "false",
    "numbers-to-expressions": "true",
    "simplify": "true",
}

PASSES = [PASS_FULL] + [PASS_LIGHT] * 6


def find_obfuscator():
    """Find javascript-obfuscator binary."""
    candidates = [
        ["javascript-obfuscator"],
        ["npx", "javascript-obfuscator"],
    ]

    # Windows: check common npm global paths
    if sys.platform == "win32":
        appdata = os.environ.get("APPDATA", "")
        if appdata:
            candidates.insert(0, [os.path.join(appdata, "npm", "javascript-obfuscator.cmd")])
        userprofile = os.environ.get("USERPROFILE", "")
        if userprofile:
            candidates.insert(0, [os.path.join(userprofile, "AppData", "Roaming", "npm", "javascript-obfuscator.cmd")])

    for cmd in candidates:
        try:
            subprocess.run(
                cmd + ["--version"],
                capture_output=True, timeout=15, shell=(sys.platform == "win32")
            )
            return cmd
        except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
            continue
    return None


def fix_bad_escapes(code):
    """Fix invalid \\x escape sequences that aren't followed by 2 hex digits."""
    import re
    # \\xNN is valid only if NN are hex digits — escape the backslash otherwise
    def replacer(m):
        after = m.group(1)
        if re.match(r'[0-9a-fA-F]{2}', after):
            return m.group(0)  # valid hex escape, keep as is
        return '\\\\x' + after  # double the backslash
    return re.sub(r'\\x(..)', replacer, code)


def run_pass(cmd_base, input_path, output_path, options, pass_num):
    """Run a single obfuscation pass."""
    args = list(cmd_base) + [input_path, "--output", output_path]
    for key, val in options.items():
        args.extend([f"--{key}", val])

    result = subprocess.run(args, capture_output=True, text=True, timeout=120,
                            shell=(sys.platform == "win32"))

    if result.returncode != 0:
        print(f"\n  [!] Pass {pass_num} error:")
        print(f"      {result.stderr.strip()}")
        return False
    return True


def main():
    if len(sys.argv) < 2:
        print(f"Usage: python {os.path.basename(__file__)} <input.js> [output.js]")
        sys.exit(1)

    input_path = os.path.abspath(sys.argv[1])
    output_path = sys.argv[2] if len(sys.argv) > 2 else None

    if not os.path.isfile(input_path):
        print(f"Error: file not found: {input_path}")
        sys.exit(1)

    # Find obfuscator
    cmd = find_obfuscator()
    if not cmd:
        print("Error: javascript-obfuscator not found.")
        print("Install it:  npm install -g javascript-obfuscator")
        sys.exit(1)

    print(f"[*] Using: {' '.join(cmd)}")

    # Read input
    with open(input_path, "r", encoding="utf-8") as f:
        content = f.read()

    # Fix invalid escape sequences
    content = fix_bad_escapes(content)

    # Obfuscate ALL content (no first line preservation)
    orig_size = len(content.encode("utf-8"))
    print(f"[*] Input: {orig_size:,} bytes")
    print(f"[*] Starting 6-pass obfuscation...\n")

    # Work in temp directory
    tmpdir = tempfile.mkdtemp(prefix="jsob_")
    try:
        current = os.path.join(tmpdir, "pass_input.js")
        with open(current, "w", encoding="utf-8") as f:
            f.write(content)

        for i, options in enumerate(PASSES):
            pass_output = os.path.join(tmpdir, f"pass_{i+1}.js")
            print(f"  Pass {i+1}/{len(PASSES)} ...", end=" ", flush=True)

            if not run_pass(cmd, current, pass_output, options, i + 1):
                print("FAILED — stopping.")
                sys.exit(1)

            size = os.path.getsize(pass_output)
            print(f"done ({size:,} bytes)")
            current = pass_output

        # Read final result
        with open(current, "r", encoding="utf-8") as f:
            obfuscated = f.read()

    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    # Write obfuscated code directly (no first line preservation)
    if output_path is None:
        base, ext = os.path.splitext(input_path)
        output_path = base + ".obf" + ext

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(obfuscated)

    out_size = len(obfuscated.encode("utf-8"))
    print(f"\n[*] Original:   {orig_size:,} bytes")
    print(f"[*] Obfuscated: {out_size:,} bytes ({out_size/max(orig_size,1)*100:.0f}%)")
    print(f"[*] Saved to:   {output_path}")


if __name__ == "__main__":
    main()
