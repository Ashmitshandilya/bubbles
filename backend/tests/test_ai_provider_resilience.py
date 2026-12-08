

def test_provider_has_bounded_transient_retry():
    import os
    source = open(os.path.join(os.path.dirname(__file__), '..', 'ai_provider.py'), encoding='utf-8').read()
    assert 'AI_MAX_RETRIES' in source
    assert 'response.status_code == 429 or response.status_code >= 500' in source
    assert 'time.sleep((AI_RETRY_BACKOFF_MS / 1000.0)' in source

