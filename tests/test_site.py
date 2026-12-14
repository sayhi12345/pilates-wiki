import json
import re
import subprocess
import unittest
from unittest.mock import patch

from tests.test_build_data import ROOT, build_data


class SiteTest(unittest.TestCase):
    def test_all_entries_are_addressable_and_reviewed(self):
        raw = (ROOT / "site/data.js").read_text(encoding="utf-8")
        data = json.loads(raw.removeprefix("window.PILATES_DATA = ").removesuffix(";\n"))
        exercises = data["exercises"]
        self.assertEqual(234, len(exercises))
        self.assertEqual(len(exercises), len({item["id"] for item in exercises}))
        with patch.object(build_data, "read_ocr", side_effect=AssertionError("Unexpected OCR fallback")):
            self.assertEqual(data, build_data.build_payload())
        for item in exercises:
            with self.subTest(exercise=item["id"]):
                self.assertTrue(item["images"], "Missing exercise illustrations")
                for image in item["images"]:
                    self.assertTrue((ROOT / "site" / image).is_file(), image)
                    page = int(re.search(r"/p(\d+)_", image)[1])
                    self.assertLessEqual(item["pageStart"], page)
                    self.assertLessEqual(page, item["pageEnd"])
                for field in ("setup", "startPosition", "flow", "principles", "keyPoints", "summary"):
                    self.assertTrue(item[field], field)
                    self.assertNotRegex(item[field], r"主要歸入|OCR|未標明|PUBLISHING|�|…$")
                for line in item["flow"].splitlines():
                    if "準備，吸氣" in line:
                        self.assertRegex(line, r"^準備，吸氣[.。…⋯]*$")

    def test_manual_pages_and_existing_plan_ids(self):
        entries = {item["id"]: item for item in build_data.build_payload()["exercises"]}
        self.assertEqual("LIFT & LOWER", entries["reformer_beginner-lft-lower"]["english"])
        self.assertEqual("p.168-169", entries["chair-side-body-twst"]["pageLabel"])
        self.assertEqual("p.170-171", entries["chair-twist"]["pageLabel"])
        self.assertEqual("基礎", entries["chair-swan-dive-prep"]["difficulty"])
        self.assertEqual("中級", entries["chair-swan-dive"]["difficulty"])
        self.assertEqual("p.92-93", entries["intermediate_advanced-spread-eagle-p92"]["pageLabel"])
        self.assertEqual("p.170-171", entries["intermediate_advanced-spread-eagle"]["pageLabel"])
        self.assertNotIn("俯臥", entries["reformer_beginner-stomach-massage"]["tags"])

    def test_footwork_breaths_follow_each_reformer_manual(self):
        flows = {item["id"]: item["flow"].splitlines() for item in build_data.build_payload()["exercises"]}
        beginner = flows["reformer_beginner-footwork"]
        intermediate = flows["reformer_intermediate-footwork"]
        self.assertTrue(beginner[1].startswith("呼氣，伸膝推開"))
        self.assertTrue(beginner[2].startswith("吸氣，屈膝"))
        self.assertTrue(intermediate[0].startswith("吸氣，伸膝推開"))
        self.assertTrue(intermediate[1].startswith("呼氣，屈膝"))

    def test_markdown_and_breath_cues(self):
        script = r"""
const app = require("fs").readFileSync("site/app.js", "utf8");
eval(app.slice(app.indexOf("function escapeHtml"), app.indexOf("els.searchInput.addEventListener")));
process.stdout.write(renderProse("**前引**\n準備，吸氣⋯呼氣，回正\n吸氣，重複\n1. 左側\n2. 右側\n- **準備，吸氣⋯**\n- <img onerror=alert()>"));
"""
        html = subprocess.check_output(["node", "-e", script], cwd=ROOT, text=True)
        self.assertIn("<strong>前引</strong>", html)
        self.assertIn("<ol>", html)
        self.assertIn("<ul>", html)
        self.assertEqual(4, html.count("<li"))
        self.assertIn("準備，吸氣</mark>⋯</p>", html)
        self.assertIn("準備，吸氣</mark>⋯</strong></li>", html)
        self.assertIn("呼氣</mark>，回正</p>", html)
        self.assertIn("吸氣</mark>，重複</p>", html)
        self.assertNotIn("<img", html)

    def test_class_planner_and_clock(self):
        subprocess.run(["node", "tests/planner.js"], cwd=ROOT, check=True)
