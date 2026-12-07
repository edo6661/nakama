"""CLI entrypoint for `python -m app.eval`."""

from app.eval.runner import main

if __name__ == "__main__":
    raise SystemExit(main())
