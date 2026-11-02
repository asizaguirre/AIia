#!/usr/bin/env python3
"""
Test script for data-conf schema/export/import alignment.
Tests the complete round-trip: export -> verify -> import -> validate expiration.
"""

import sys
import os
import json
import tempfile
import subprocess
import time
from pathlib import Path

# Add project root to path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

def run_cmd(cmd, cwd=None, env=None, input_data=None):
    """Run command and return (returncode, stdout, stderr)"""
    result = subprocess.run(
        cmd, shell=True, cwd=cwd or PROJECT_ROOT,
        capture_output=True, text=True, env=env, input=input_data
    )
    return result.returncode, result.stdout, result.stderr

def test_data_conf_schema_validation():
    """Test that exported data-conf matches schema"""
    print("\n=== Test 1: Schema Validation ===")

    # Create a test data-conf using the tool
    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Copy keys if they exist
        key_dir = tmpdir / "keys"
        key_dir.mkdir()

        # Run export
        cmd = f"python3 bin/data-conf-tool export -o {tmpdir}/test.data-conf --ttl-days 1 -p 'testpassphrase123'"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Export failed: {err}")
            return False

        # Load and validate against schema
        import jsonschema
        schema_path = PROJECT_ROOT / "data-node/config/schemas/data-conf.schema.json"
        with open(schema_path) as f:
            schema = json.load(f)

        conf_path = tmpdir / "test.data-conf"
        if not conf_path.exists():
            # Check if it was created in data-node dir
            conf_path = PROJECT_ROOT / "data-node" / "test.data-conf"

        with open(conf_path) as f:
            envelope = json.load(f)

        try:
            jsonschema.validate(envelope, schema)
            print("PASS: Exported envelope validates against schema")
        except jsonschema.ValidationError as e:
            print(f"FAIL: Schema validation error: {e.message}")
            print(f"  Path: {' -> '.join(str(p) for p in e.path)}")
            return False

        # Check required fields exist
        required = ["magic", "version", "cluster_id", "created_at", "expires_at", "kdf", "cipher", "payload_b64", "signature", "integrity_sha256"]
        for field in required:
            if field not in envelope:
                print(f"FAIL: Missing required field: {field}")
                return False

        print("PASS: All required fields present")

        # Verify created_at and expires_at are integers
        if not isinstance(envelope["created_at"], int):
            print(f"FAIL: created_at should be integer, got {type(envelope['created_at'])}")
            return False
        if not isinstance(envelope["expires_at"], int):
            print(f"FAIL: expires_at should be integer, got {type(envelope['expires_at'])}")
            return False

        # Verify expires_at > created_at
        if envelope["expires_at"] <= envelope["created_at"]:
            print(f"FAIL: expires_at ({envelope['expires_at']}) should be > created_at ({envelope['created_at']})")
            return False

        print("PASS: Time fields are valid")

        # Cleanup
        if conf_path.exists():
            conf_path.unlink()

    return True

def test_data_conf_expiration_validation():
    """Test that expired envelopes are rejected"""
    print("\n=== Test 2: Expiration Validation ===")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Create an expired envelope (ttl-days = 0 means already expired)
        cmd = f"python3 bin/data-conf-tool export -o {tmpdir}/expired.data-conf --ttl-days 0 -p 'testpassphrase123'"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Export failed: {err}")
            return False

        conf_path = tmpdir / "expired.data-conf"
        if not conf_path.exists():
            conf_path = PROJECT_ROOT / "data-node" / "expired.data-conf"

        # Try to verify - should fail with exit code 4
        cmd = f"python3 bin/data-conf-tool verify {conf_path}"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret == 4:
            print("PASS: Expired envelope correctly rejected by verify")
        else:
            print(f"FAIL: Expected exit code 4 for expired envelope, got {ret}")
            print(f"  stdout: {out}")
            print(f"  stderr: {err}")
            return False

        # Try to import - should fail
        cmd = f"python3 back-node/bin/back-node-tool import-data-conf {conf_path} -p 'testpassphrase123' --trusted-fingerprint DUMMY"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT)

        if ret == 4:
            print("PASS: Expired envelope correctly rejected by import")
        else:
            print(f"FAIL: Expected exit code 4 for expired import, got {ret}")
            return False

        # Cleanup
        if conf_path.exists():
            conf_path.unlink()

    return True

def test_data_conf_verify_fingerprint():
    """Test fingerprint verification"""
    print("\n=== Test 3: Fingerprint Verification ===")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Export with known passphrase
        cmd = f"python3 bin/data-conf-tool export -o {tmpdir}/test.data-conf --ttl-days 1 -p 'testpassphrase123'"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Export failed: {err}")
            return False

        conf_path = tmpdir / "test.data-conf"
        if not conf_path.exists():
            conf_path = PROJECT_ROOT / "data-node" / "test.data-conf"

        # Extract fingerprint from output
        import re
        fingerprint_match = re.search(r'Fingerprint: ([A-F0-9]{16})', out)
        if not fingerprint_match:
            print("FAIL: Could not extract fingerprint from output")
            return False
        fingerprint = fingerprint_match.group(1)

        # Verify with correct fingerprint
        cmd = f"python3 bin/data-conf-tool verify {conf_path} --trusted-fingerprint {fingerprint}"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret == 0:
            print("PASS: Valid fingerprint accepted")
        else:
            print(f"FAIL: Valid fingerprint rejected: {err}")
            return False

        # Verify with wrong fingerprint
        wrong_fp = "0" * 16
        cmd = f"python3 bin/data-conf-tool verify {conf_path} --trusted-fingerprint {wrong_fp}"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret == 3:
            print("PASS: Invalid fingerprint correctly rejected")
        else:
            print(f"FAIL: Expected exit code 3 for invalid fingerprint, got {ret}")
            return False

        # Cleanup
        if conf_path.exists():
            conf_path.unlink()

    return True

def test_data_conf_roundtrip():
    """Test full round-trip: export -> decrypt -> verify payload"""
    print("\n=== Test 4: Round-trip Decrypt ===")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Export
        cmd = f"python3 bin/data-conf-tool export -o {tmpdir}/test.data-conf --ttl-days 1 -p 'testpassphrase123'"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Export failed: {err}")
            return False

        conf_path = tmpdir / "test.data-conf"
        if not conf_path.exists():
            conf_path = PROJECT_ROOT / "data-node" / "test.data-conf"

        # Decrypt
        cmd = f"python3 bin/data-conf-tool decrypt {conf_path} -p 'testpassphrase123' --raw-json"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Decrypt failed: {err}")
            return False

        try:
            payload = json.loads(out.strip())
            print(f"PASS: Decrypted payload successfully")
            print(f"  Cluster ID: {payload.get('cluster_id')}")
            print(f"  Schema version: {payload.get('schema_version')}")
            print(f"  Created at: {payload.get('created_at')}")
            print(f"  Endpoints: postgres={payload['endpoints']['postgres']['host']}:{payload['endpoints']['postgres']['port']}")
        except json.JSONDecodeError as e:
            print(f"FAIL: Decrypted output is not valid JSON: {e}")
            return False

        # Verify payload has required fields
        required_payload = ["schema_version", "cluster_id", "created_at", "expires_at", "endpoints"]
        for field in required_payload:
            if field not in payload:
                print(f"FAIL: Missing payload field: {field}")
                return False

        # Cleanup
        if conf_path.exists():
            conf_path.unlink()

    return True

def test_data_conf_tamper_detection():
    """Test that tampered envelopes are detected"""
    print("\n=== Test 5: Tamper Detection ===")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Export
        cmd = f"python3 bin/data-conf-tool export -o {tmpdir}/test.data-conf --ttl-days 1 -p 'testpassphrase123'"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret != 0:
            print(f"FAIL: Export failed: {err}")
            return False

        conf_path = tmpdir / "test.data-conf"
        if not conf_path.exists():
            conf_path = PROJECT_ROOT / "data-node" / "test.data-conf"

        # Tamper with the ciphertext
        with open(conf_path) as f:
            envelope = json.load(f)

        # Corrupt the payload
        envelope["payload_b64"] = envelope["payload_b64"][:-4] + "AAAA"

        with open(conf_path, "w") as f:
            json.dump(envelope, f)

        # Verify should fail
        cmd = f"python3 bin/data-conf-tool verify {conf_path}"
        ret, out, err = run_cmd(cmd, cwd=PROJECT_ROOT / "data-node")

        if ret == 2:
            print("PASS: Tampered envelope correctly rejected (integrity check)")
        else:
            print(f"FAIL: Expected exit code 2 for tampered envelope, got {ret}")
            return False

        # Cleanup
        if conf_path.exists():
            conf_path.unlink()

    return True

def main():
    print("=" * 60)
    print("  AlEx Grid — data-conf Schema Alignment Tests")
    print("=" * 60)

    tests = [
        test_data_conf_schema_validation,
        test_data_conf_expiration_validation,
        test_data_conf_verify_fingerprint,
        test_data_conf_roundtrip,
        test_data_conf_tamper_detection,
    ]

    passed = 0
    failed = 0

    for test in tests:
        try:
            if test():
                passed += 1
            else:
                failed += 1
        except Exception as e:
            print(f"FAIL: {test.__name__} raised exception: {e}")
            failed += 1

    print("\n" + "=" * 60)
    print(f"  Results: {passed} passed, {failed} failed")
    print("=" * 60)

    return failed == 0

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)