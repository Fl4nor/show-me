import json
import re
import sys
from html.parser import HTMLParser


def normalize(text):
    text = re.sub(r"\d{4}-\d{2}-\d{2}[T ]\d\d:\d\d:\d\d(?:\.\d+Z)?", "<timestamp>", text)
    text = re.sub(r"\b0\.[234]\.0(?:-rc\.\d+)?\b", "<version>", text)
    text = re.sub(r"\bExited (\d+) in \d+ms\b", r"Exited \1 in <duration>", text)
    return re.sub(r"(?<= · )\d+ms\b", "<duration>", text)


class Canonical(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tokens = []
        self.preformatted = False

    def handle_starttag(self, tag, attrs):
        self.tokens.append([tag, sorted((key, normalize(value) if value is not None else None)
                                        for key, value in attrs)])
        if tag in {"pre", "script", "style"}:
            self.preformatted = True

    def handle_data(self, data):
        data = data if self.preformatted else " ".join(data.split())
        if data:
            self.tokens.append(["text", normalize(data)])

    def handle_endtag(self, tag):
        if tag in {"pre", "script", "style"}:
            self.preformatted = False
        self.tokens.append(["/" + tag])

    def handle_decl(self, decl):
        self.tokens.append(["!", decl])

    def handle_comment(self, data):
        self.tokens.append(["comment", data])


parser = Canonical()
parser.feed(sys.stdin.read())
for token in parser.tokens:
    print(json.dumps(token, ensure_ascii=False))
