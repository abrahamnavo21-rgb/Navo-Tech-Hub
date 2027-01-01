"""Sets a new password for someone who is locked out: python -m staffdesk.admin owner@example.com"""
import getpass
import sys

from . import db

if len(sys.argv) != 2:
    sys.exit(__doc__)
db.init()
password = getpass.getpass("New password (at least 10 characters): ")
if len(password) < 10:
    sys.exit("That password is too short.")
if not db.set_password(sys.argv[1].strip().lower(), password):
    sys.exit("There is no account with this email.")
print("Password changed.")
