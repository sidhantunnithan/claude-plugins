import json
import os
import sys
import urllib.request


def main():
    base, dest = sys.argv[1], sys.argv[2]
    os.makedirs(dest, exist_ok=True)
    print("getting manifest", file=sys.stderr)
    manifest = json.load(urllib.request.urlopen(base + "/manifest.json"))
    for f in manifest["files"]:
        path = os.path.join(dest, os.path.basename(f["path"]))
        if os.path.exists(path) and os.path.getsize(path) == f["size"]:
            continue
        r = urllib.request.urlopen(base + "/" + f["path"])
        with open(path, "wb") as out:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                out.write(chunk)
    with open(os.path.join(dest, "VERSION"), "w") as out:
        out.write(manifest["version"])
    print(dest)


main()
