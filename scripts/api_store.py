"""Reads and writes the database through its web API, with the secret key."""
import json
import time

import requests


class Store:
    def __init__(self, url, key):
        self.base = url.rstrip("/") + "/rest/v1/"
        self.http = requests.Session()
        self.http.headers.update({"apikey": key, "Content-Type": "application/json"})
        if key.startswith("eyJ"):  # old-style service_role keys are also sent as a bearer token
            self.http.headers["Authorization"] = f"Bearer {key}"

    def post(self, path, body, **headers):
        for attempt in range(3):
            try:
                r = self.http.post(self.base + path, data=json.dumps(body), headers=headers, timeout=60)
                if r.status_code < 500:
                    break
            except requests.RequestException:
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)
        if not r.ok:
            raise RuntimeError(f"API {path}: HTTP {r.status_code} {r.text[:300]}")
        return r.json() if r.content else None

    def upsert(self, table, rows, key="symbol"):
        for i in range(0, len(rows), 500):
            self.post(f"{table}?on_conflict={key}", rows[i:i + 500], Prefer="resolution=merge-duplicates,return=minimal")

    def rpc(self, name, **args):
        return self.post(f"rpc/{name}", args)
