import os
import sys
import tempfile

os.environ["MATCH_DATA"] = tempfile.mkdtemp(prefix="match-test-")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
