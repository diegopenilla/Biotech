"""Contract between the pipeline and the app: every JSON file the pipeline writes must
validate against the JSON Schema exported from the app's zod schemas
(content/schema/*.schema.json, regenerated with `npm run schema` in app/)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from atlas_pipeline.content import APP_PUBLIC, CONTENT, available_entries, compiled_locales

SCHEMAS = CONTENT / "schema"


def validator(name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS / f"{name}.schema.json").read_text())
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def assert_valid(name: str, path: Path) -> None:
    errors = sorted(validator(name).iter_errors(json.loads(path.read_text())), key=lambda e: list(e.path))
    assert not errors, f"{path.relative_to(APP_PUBLIC)}: " + "; ".join(
        f"{'/'.join(map(str, e.path)) or '<root>'}: {e.message}" for e in errors[:5]
    )


@pytest.mark.parametrize("lang", compiled_locales())
def test_codex_index_matches_app_schema(lang):
    assert_valid("codex-index", APP_PUBLIC / "codex" / lang / "index.json")


@pytest.mark.parametrize("lang", compiled_locales())
@pytest.mark.parametrize("entry_id", available_entries())
def test_entry_matches_app_schema(entry_id, lang):
    assert_valid("entry", APP_PUBLIC / "codex" / lang / f"{entry_id}.json")


@pytest.mark.parametrize("meta", sorted((APP_PUBLIC / "packs").glob("*/*/meta.json")), ids=lambda p: str(p.parent.relative_to(APP_PUBLIC / "packs")))
def test_pack_meta_matches_app_schema(meta):
    assert_valid("molecule-meta", meta)


def test_schema_rejects_bad_content():
    """The contract has teeth: a meta.json missing its provenance fails, and so does a page
    with a key the app does not know (zod would drop it without a word)."""
    meta = json.loads(next((APP_PUBLIC / "packs").glob("*/*/meta.json")).read_text())
    del meta["source"]["doi"]
    assert list(validator("molecule-meta").iter_errors(meta))
    entry = json.loads(next((APP_PUBLIC / "codex").glob("*/*.json")).read_text())
    if entry.get("schema", "").startswith("atlas.entry"):
        entry["parts"][0]["nmae"] = "typo"
        assert list(validator("entry").iter_errors(entry))
