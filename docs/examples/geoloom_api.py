"""Read-only example. Set GEOLOOM_API_TOKEN in the current process environment."""
import json
import os
from http.client import HTTPConnection

port = int(os.getenv("GEOLOOM_PORT", "8765"))
headers = {
    "Authorization": "Bearer " + os.environ["GEOLOOM_API_TOKEN"],
    "Content-Type": "application/json",
}


def call(path, body=None):
    connection = HTTPConnection("127.0.0.1", port, timeout=45)
    try:
        connection.request("GET" if body is None else "POST", "/api/v1/" + path,
                           None if body is None else json.dumps(body), headers)
        response = connection.getresponse()
        data = json.load(response)
        if response.status != 200:
            raise RuntimeError(response.status, data["error"]["code"])
        return data
    finally:
        connection.close()


if __name__ == "__main__":
    print(call("status"))
    points = [[40.6932, 43.6391], [40.705, 43.65]]
    print(call("measure/distance", {"points": points}))
    print(call("terrain/profile", {"points": points, "samples": 32})["stats"])
