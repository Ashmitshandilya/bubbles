"""Response headers every answer carries."""
from __future__ import annotations
def security_headers()->dict:
    return {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY",
            "Strict-Transport-Security":"max-age=31536000; includeSubDomains","Permissions-Policy":"camera=(), microphone=(), geolocation=()"}
