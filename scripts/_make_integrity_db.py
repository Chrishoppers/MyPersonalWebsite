"""Create an isolated copy of the main MBTI database for AI integrity tests.

Usage:
  python scripts/_make_integrity_db.py
  # then start a test instance:
  #   $env:ASPNETCORE_ENVIRONMENT='Development'
  #   $env:ASPNETCORE_URLS='http://127.0.0.1:5092'
  #   $env:Mbti__DatabasePath='App_Data/mbti-integrity-test.db'
  #   dotnet run --no-build --no-launch-profile --project MyPersonalWebsite.csproj
  #   python scripts/test_integrity.py
"""
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parent.parent
src = sqlite3.connect(str(root / 'App_Data' / 'mbti.db'))
dst = sqlite3.connect(str(root / 'App_Data' / 'mbti-integrity-test.db'))
src.backup(dst)
dst.close()
src.close()
print('copied integrity test db')
