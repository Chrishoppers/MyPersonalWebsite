import urllib.request, urllib.parse, base64, json, io, os, re, sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# 目标版本（新增版本）
TARGET_VERSIONS = ["外研版", "北师大", "译林版", "冀教版", "仁爱版", "沪教版", "牛津版", "北京版", "鲁教版"]

def api_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "ps"})
    r = urllib.request.urlopen(req, timeout=40)
    return json.loads(r.read().decode())

def dl_file(path):
    url = "https://api.github.com/repos/lilinji/English/contents/" + urllib.parse.quote(path)
    j = api_get(url)
    return base64.b64decode(j["content"])

# 1. 获取树
tree = api_get("https://api.github.com/repos/lilinji/English/git/trees/main?recursive=1")
prefix = "1.全国各大教材版本中小学同步/"
xlsx_paths = [t["path"] for t in tree["tree"]
              if t["type"] == "blob" and t["path"].startswith(prefix) and t["path"].endswith(".xlsx")]

selected = [p for p in xlsx_paths if (p.split("/")[1] if len(p.split("/")) > 1 else "") in TARGET_VERSIONS]
print("选中 xlsx 数量:", len(selected), file=sys.stderr)

import openpyxl

books = []
fail = 0
for p in selected:
    try:
        data = dl_file(p)
        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        words = []
        # 表头：单词 / 英音 / 美音 / 释义
        for i, row in enumerate(ws.iter_rows(values_only=True)):
            if i == 0:
                continue
            en = row[0] if len(row) > 0 else None
            if not en:
                continue
            en = str(en).strip()
            if not en:
                continue
            ph = ""
            if len(row) > 1 and row[1]:
                ph = str(row[1]).strip().strip("[]")
            elif len(row) > 2 and row[2]:
                ph = str(row[2]).strip().strip("[]")
            cn = ""
            if len(row) > 3 and row[3]:
                cn = str(row[3]).split("\n")[0].strip()
            en = re.sub(r'"', "", en)
            ph = re.sub(r'"', "", ph)
            cn = re.sub(r'"', "", cn)
            words.append({"en": en, "ph": "/" + ph + "/" if ph else "", "cn": cn})
        if not words:
            continue
        # 名称：版本 + 册名（去掉扩展名，去掉版本前缀）
        parts = p.split("/")
        version = parts[1]
        fname = parts[-1].replace(".xlsx", "")
        name = version + " " + fname
        books.append({"name": name, "words": words})
        print("OK:", name, len(words), "词", file=sys.stderr)
    except Exception as e:
        fail += 1
        print("FAIL:", p, str(e)[:60], file=sys.stderr)

print("成功:", len(books), "册, 失败:", fail, file=sys.stderr)

# 生成 JS
out = io.StringIO()
out.write("// 多版本教材同步词库（English Vocabulary Vault）\n")
out.write("window.WORD_BANK_VERSIONS = [\n")
for b in books:
    out.write("  { name: %r, words: [" % b["name"])
    arr = []
    for w in b["words"]:
        arr.append('{en:%r,ph:%r,cn:%r}' % (w["en"], w["ph"], w["cn"]))
    out.write(",".join(arr))
    out.write("] },\n")
out.write("];\n")

outpath = r"C:\Users\CSH\Desktop\1\wwwroot\js\word-bank-versions.js"
open(outpath, "w", encoding="utf-8").write(out.getvalue())
print("written:", outpath, os.path.getsize(outpath), "bytes", file=sys.stderr)
