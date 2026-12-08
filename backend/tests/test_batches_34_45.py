from memory_manager import extract_explicit_personal_facts
from response_formatter import normalize_response

def test_identity_extraction():
    facts=extract_explicit_personal_facts("My name is Ashmit.")
    assert facts and facts[0]["key"]=="name" and facts[0]["value"]=="Ashmit"

def test_explicit_personal_facts():
    facts=extract_explicit_personal_facts("I live in Chennai and I work as a student.")
    assert {f["key"] for f in facts} >= {"location","occupation"}

def test_response_format():
    friendly="First sentence. Second sentence. Third sentence. Fourth sentence. Fifth sentence."
    assert normalize_response(friendly)==friendly            # a conversational paragraph is never turned into bullets
    assert normalize_response("A\n\n\n\nB")=="A\n\nB"
    assert normalize_response("  ")


