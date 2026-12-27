"""Superset settings for the optional local BI layer (compose profile `bi`)."""

import os

SECRET_KEY = os.environ["SUPERSET_SECRET_KEY"]
SQLALCHEMY_DATABASE_URI = "sqlite:////app/superset_home/superset.db"
WTF_CSRF_ENABLED = True
BABEL_DEFAULT_LOCALE = "pt_BR"

# Only the product's /bi page may embed Superset.
FRAME_ANCESTORS = os.environ.get("SUPERSET_FRAME_ANCESTORS", "http://localhost:3000").split()

TALISMAN_ENABLED = True
TALISMAN_CONFIG = {
    "content_security_policy": {
        "base-uri": ["'self'"],
        "default-src": ["'self'"],
        "img-src": ["'self'", "blob:", "data:"],
        "worker-src": ["'self'", "blob:"],
        "connect-src": ["'self'"],
        "object-src": "'none'",
        "style-src": ["'self'", "'unsafe-inline'"],
        "script-src": ["'self'", "'strict-dynamic'"],
        "frame-ancestors": ["'self'", *FRAME_ANCESTORS],
    },
    "content_security_policy_nonce_in": ["script-src"],
    "force_https": False,
    "session_cookie_secure": False,
    # frame-ancestors above replaces X-Frame-Options, which cannot name another origin.
    "frame_options": None,
}
