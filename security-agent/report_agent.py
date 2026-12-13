"""
AI Vulnerability-Report Agent  (beginner version)
=================================================

What this does:
  1. Reads raw security-scanner output from a text file.
  2. Sends it to Claude (Anthropic's AI).
  3. Claude explains each issue in plain English, rates how serious it is,
     and suggests a fix.
  4. Saves a clean report you could hand to a non-technical client.

IMPORTANT - LEGAL & ETHICAL USE:
  Only scan systems you OWN or have WRITTEN PERMISSION to test.
  Good practice targets: your own test site, OWASP Juice Shop on your machine,
  TryHackMe, Hack The Box, or an official bug-bounty program.
  Scanning anyone else's system without permission is illegal.

How to run (see README.md for full setup):
  1. pip install -r requirements.txt
  2. export ANTHROPIC_API_KEY="your-key-here"
  3. python report_agent.py sample_scan.txt
"""

import os
import sys
from datetime import datetime

# The official Anthropic library. Installed via requirements.txt.
from anthropic import Anthropic


# ---------------------------------------------------------------------------
# Step 1: Read the scanner output
# ---------------------------------------------------------------------------
def read_scan_file(path):
    """Open the text file and return everything inside it as a string."""
    if not os.path.exists(path):
        print(f"[!] File not found: {path}")
        sys.exit(1)

    with open(path, "r", encoding="utf-8") as f:
        return f.read()


# ---------------------------------------------------------------------------
# Step 2: Ask Claude to turn the raw output into a readable report
# ---------------------------------------------------------------------------
def analyze_with_claude(scan_text):
    """Send the scan to Claude and return its written report."""

    # The library automatically reads your key from the
    # ANTHROPIC_API_KEY environment variable.
    client = Anthropic()

    # This "prompt" is the instruction we give the AI. Clear instructions
    # produce better reports. Edit this text to change how the report reads.
    prompt = f"""You are a security analyst writing a report for a small-business
owner who is NOT technical. Below is raw output from a security scanner.

For each issue you find:
  - Give it a short, plain-English title.
  - Rate the severity: Critical / High / Medium / Low.
  - Explain in 1-2 simple sentences what the risk is.
  - Give a clear, practical fix.

Start the report with a 2-3 sentence summary a busy owner can read in 15 seconds.
Do not invent issues that are not in the scan. If the scan is empty or clean,
say so.

RAW SCANNER OUTPUT:
{scan_text}
"""

    # This is the actual call to the AI.
    message = client.messages.create(
        model="claude-opus-4-8",   # the AI model doing the thinking
        max_tokens=2000,           # roughly how long the answer can be
        messages=[
            {"role": "user", "content": prompt}
        ],
    )

    # Claude returns the text inside message.content[0].text
    return message.content[0].text


# ---------------------------------------------------------------------------
# Step 3: Save the report to a file
# ---------------------------------------------------------------------------
def save_report(report_text):
    """Write the finished report to a timestamped file and return its name."""
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    filename = f"report_{stamp}.md"

    with open(filename, "w", encoding="utf-8") as f:
        f.write("# Security Report\n\n")
        f.write(f"_Generated: {stamp}_\n\n")
        f.write(report_text)

    return filename


# ---------------------------------------------------------------------------
# Main: ties the three steps together
# ---------------------------------------------------------------------------
def main():
    # Read the file name the user typed after "python report_agent.py"
    if len(sys.argv) < 2:
        print("Usage: python report_agent.py <scan_file.txt>")
        print("Example: python report_agent.py sample_scan.txt")
        sys.exit(1)

    scan_path = sys.argv[1]

    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("[!] No API key found.")
        print('    Run:  export ANTHROPIC_API_KEY="your-key-here"')
        sys.exit(1)

    print(f"[*] Reading scan: {scan_path}")
    scan_text = read_scan_file(scan_path)

    print("[*] Asking Claude to analyze it...")
    report = analyze_with_claude(scan_text)

    print("[*] Saving report...")
    filename = save_report(report)

    print(f"[+] Done! Report saved to: {filename}\n")
    print("----- REPORT PREVIEW -----\n")
    print(report)


if __name__ == "__main__":
    main()
