#!/usr/bin/env bash
# Sets up a fresh Ubuntu server (e.g. Oracle Cloud Always Free) to make and post the videos by itself.
# Run once, inside the project folder:  bash tools/server_setup.sh
set -e
cd "$(dirname "$0")/.."
sudo apt-get update
# git and python, the voice for birthday videos, and fonts for emoji and Polish letters
sudo apt-get install -y git python3-venv python3-pip espeak-ng fonts-noto-color-emoji fonts-dejavu
# everything Python needs, in its own folder (.venv) so it never clashes with the system
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install playwright numpy imageio-ffmpeg google-api-python-client google-auth-oauthlib
# the browser that records the videos, with the system libraries it needs
sudo .venv/bin/python -m playwright install-deps chromium
.venv/bin/python -m playwright install chromium
echo
echo "Ready. Next: copy your keys and settings over (see the README), then test with:"
echo "  .venv/bin/python tools/daily.py --no-upload"
