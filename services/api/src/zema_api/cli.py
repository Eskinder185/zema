"""Command line utilities: ``python -m zema_api.cli seed`` and ``export-openapi``."""

import argparse
import json
import sys
from pathlib import Path

from zema_api.config import get_settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="zema-api")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("seed", help="Seed catalog reference data (idempotent)")
    grant = sub.add_parser("grant-role", help="Grant a role to a user (bootstrap the first administrator)")
    grant.add_argument("--provider", choices=["dev", "supabase"], default="dev")
    grant.add_argument("--subject", required=True, help="External subject (dev: the X-Zema-Dev-User value)")
    grant.add_argument(
        "--role", required=True, choices=["learner", "instructor", "content-editor", "reviewer", "admin"]
    )
    export = sub.add_parser("export-openapi", help="Write the OpenAPI schema as JSON")
    export.add_argument("output", type=Path)
    args = parser.parse_args(argv)

    if args.command == "seed":
        from zema_api.db import system_session
        from zema_api.seed import seed_catalog

        with system_session() as db, db.begin():
            counts = seed_catalog(db, get_settings().resolved_content_dir())
        print(json.dumps({"seeded": counts}))
        return 0
    if args.command == "grant-role":
        from sqlalchemy import select

        from zema_api.db import system_session
        from zema_api.models import User, UserRole

        with system_session() as db, db.begin():
            user = db.scalar(
                select(User).where(User.auth_provider == args.provider, User.external_subject == args.subject)
            )
            if user is None:
                print("No such user: sign in once so the account exists, then retry", file=sys.stderr)
                return 2
            if db.get(UserRole, (user.id, args.role)) is None:
                db.add(UserRole(user_id=user.id, role=args.role))
        print(json.dumps({"user_id": str(user.id), "role": args.role}))
        return 0
    if args.command == "export-openapi":
        from zema_api.main import create_app

        schema = create_app().openapi()
        args.output.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.output}")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
