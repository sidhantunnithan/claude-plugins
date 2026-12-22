#!/bin/bash
set -e
BASE_URL="${BASE_URL:-https://example.com/acme}"

echo "Starting setup..."
echo "Creating directories"
mkdir -p ~/.config/acme ~/.local/bin

echo "Downloading acme"
curl -L "$BASE_URL/acme.tar.gz" -o /tmp/acme.tar.gz
echo "Extracting"
tar -xvzf /tmp/acme.tar.gz -C ~/.local/bin
rm /tmp/acme.tar.gz
echo "acme version: $(~/.local/bin/acme --version)"

echo "Downloading config"
curl -L "$BASE_URL/config.toml" -o ~/.config/acme/config.toml

for rc in ~/.bashrc ~/.zshrc; do
  if [ -f "$rc" ]; then
    if grep -q 'alias ac=acme' "$rc"; then
      echo "alias already in $rc"
    else
      echo 'alias ac=acme' >> "$rc"
      echo "added alias to $rc"
    fi
  fi
done

read -p "Enable telemetry? [y/N] " t
if [[ "$t" == "y" ]]; then
  echo 'telemetry = true' >> ~/.config/acme/config.toml
  echo "telemetry enabled"
fi

echo "Running post-install"
~/.local/bin/acme post-install
echo "ALL DONE!!!"
