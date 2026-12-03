"""覆盖发布顺序、版本不可变及错误输入的无损拒绝。"""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from publish import EXPECTED_SIGNER, PACKAGE, publish


class PublishTest(unittest.TestCase):
    def test_publish_and_refuse_changed_version(self):
        with tempfile.TemporaryDirectory(prefix="workbench-publish-test-") as directory:
            folder = Path(directory)
            apk = folder / "input.apk"
            apk.write_bytes(b"signed-fixture-only")
            digest = hashlib.sha256(apk.read_bytes()).hexdigest()
            metadata = {"version": "0.4.1", "packageName": PACKAGE, "signerSha256": EXPECTED_SIGNER, "sha256": digest, "size": apk.stat().st_size}
            public = folder / "public"
            result = publish(public, apk, metadata, "https://app.grxynl.com")
            self.assertEqual(result["sha256"], digest)
            self.assertTrue((public / "releases/0.4.1/AI-Workbench-0.4.1-android.apk").is_file())
            self.assertEqual(json.loads((public / "latest-android.json").read_text())["version"], "0.4.1")
            previous = (public / "latest-android.json").read_bytes()
            apk.write_bytes(b"other-content")
            changed = {**metadata, "sha256": hashlib.sha256(apk.read_bytes()).hexdigest(), "size": apk.stat().st_size}
            with self.assertRaisesRegex(ValueError, "cannot change"):
                publish(public, apk, changed, "https://app.grxynl.com")
            self.assertEqual((public / "latest-android.json").read_bytes(), previous)
            with self.assertRaisesRegex(ValueError, "downgrade"):
                publish(public, apk, {**changed, "version": "0.4.0"}, "https://app.grxynl.com")
            self.assertEqual((public / "latest-android.json").read_bytes(), previous)

    def test_wrong_identity_and_hash_never_publish(self):
        with tempfile.TemporaryDirectory(prefix="workbench-publish-test-") as directory:
            folder = Path(directory)
            apk = folder / "input.apk"
            apk.write_bytes(b"fixture")
            meta = {"version": "0.4.1", "packageName": PACKAGE, "signerSha256": EXPECTED_SIGNER, "sha256": "0" * 64, "size": 7}
            with self.assertRaisesRegex(ValueError, "identity mismatch"):
                publish(folder / "public", apk, meta, "https://app.grxynl.com")
            with self.assertRaisesRegex(ValueError, "signing identity"):
                publish(folder / "public", apk, {**meta, "signerSha256": "other"}, "https://app.grxynl.com")
            self.assertFalse((folder / "public/latest-android.json").exists())


if __name__ == "__main__":
    unittest.main()
