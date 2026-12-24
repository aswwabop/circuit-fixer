#!/usr/bin/env python3
"""
网表自动判定脚本（纯本地，无第三方依赖）

用法：
  # 判定单个结果（JSON 或 SPICE 网表文本）
  python3 judge.py --image A1-P --input results/A1-P/components.json
  python3 judge.py --image A1-P --input results/A1-P/netlist.txt

  # 批量判定一个目录：每个子目录名是图ID，内含 components.json 或 netlist.txt
  python3 judge.py --batch results/ --out report.md

  # 自测
  python3 judge.py --self-test

输入 JSON 格式（对齐运行手册保存的原始输出，字段可缺省）：
  {"image_id": "A1-P",
   "components": [
     {"id": "el_xxx", "type": "resistor", "nodes": ["n1", "n2"],
      "value": 2, "value_text": "2Ω", "confidence": 0.85, "polarity": "as_drawn"}
   ]}
  type 可用：resistor/capacitor/inductor/voltage_source/current_source/
            unknown/terminal/ground，也认 R/C/L/V/I 缩写。
  nodes 两端顺序即极性：电压源 nodes[0] 为 +；电流源方向 nodes[0]->nodes[1]。
  地节点写 "0"、"gnd" 或 "ground" 均可。
  value 可为数字或字符串（"10k"、"1Meg"、"j40"、"-j10"、"10∠30°"）。

输出：每张图一行判定（Markdown 表格），印刷版(-P)与手绘风格版(-H)分开汇总。
"""
import argparse, itertools, json, math, os, re, sys
from collections import Counter

# ---------------- 标准答案（已验收 20 张清单，10 个电路 × P/H 同答案） ----------------
# 元件: (类型, 节点A, 节点B, 数值)；电压源 A=+；电流源方向 A->B；地=0
GROUND_TRUTH = {
    "A1": [("V",1,0,12),("R",1,2,2),("R",2,0,6),("R",2,0,3)],
    "A2": [("V",1,0,10),("R",1,2,5),("R",2,3,10),("R",3,0,10),("R",2,0,20)],
    "B1": [("V",3,0,10),("R",3,1,100),("R",1,0,100),("R",3,2,200),("R",2,0,200),("R",1,2,50)],
    "B2": [("V",3,0,12),("R",3,1,100),("R",1,0,200),("R",3,2,200),("R",2,0,200),("R",1,2,100)],
    "C1": [("V",1,0,12),("R",1,2,4),("R",2,0,8),("V",3,0,6),("R",3,4,2),("R",4,0,4)],
    "C2": [("V",1,0,20),("R",1,2,5),("R",2,0,15),("V",3,0,9),("R",3,4,3),("R",4,0,6)],
    "D1": [("V",1,0,10),("R",1,2,5),("R",2,0,10),("I",2,0,1)],
    "D2": [("V",1,0,12),("R",1,2,4),("R",2,0,6),("I",0,2,2)],
    "E1": [("V",1,0,10),("R",1,2,30),("L",2,3,40j),("C",3,0,-10j)],
    "E2": [("V",1,0,20),("R",1,2,10),("R",2,0,20),("L",2,0,20j),("C",2,0,-20j)],
}
EXPECTED_V = {  # 预期节点电压（节点法复核）
    "A1": {1:12, 2:6}, "A2": {1:10, 2:6.666667, 3:3.333333},
    "B1": {3:10, 1:5, 2:5}, "B2": {3:12, 1:7.5, 2:6.75},
    "C1": {1:12, 2:8, 3:6, 4:4}, "C2": {1:20, 2:15, 3:9, 4:6},
    "D1": {1:10, 2:3.333333}, "D2": {1:12, 2:12},
    "E1": {1:10, 2:5+5j, 3:-1.666667-1.666667j}, "E2": {1:20, 2:13.333333},
}
TYPE_MAP = {"resistor":"R","capacitor":"C","inductor":"L","voltage_source":"V",
            "current_source":"I","unknown":"UNKNOWN","terminal":"TERMINAL","ground":"GND",
            "r":"R","c":"C","l":"L","v":"V","i":"I"}
ORDERED = {"V","I"}  # 极性/方向敏感

def norm_type(t):
    return TYPE_MAP.get(str(t).strip().lower(), str(t).strip().upper())

def norm_node(n):
    s = str(n).strip().lower()
    return "0" if s in ("0","gnd","ground","earth") else s

def parse_value(v):
    """数值解析：数字 / 工程记法 / j阻抗 / 幅值∠角度。失败返回 None。"""
    if v is None: return None
    if isinstance(v,(int,float)): return complex(v)
    s = str(v).strip().replace("Ω","").replace("ohm","").replace(" ","")
    if not s: return None
    m = re.match(r"^([+-]?[\d.]+)∠([+-]?[\d.]+)°?$", s)
    if m:
        mag, ang = float(m.group(1)), math.radians(float(m.group(2)))
        return mag*complex(math.cos(ang), math.sin(ang))
    mult = 1.0
    for suf, f in (("Meg",1e6),("meg",1e6),("k",1e3),("K",1e3),("M",1e-3),
                   ("m",1e-3),("u",1e-6),("µ",1e-6),("n",1e-9),("p",1e-12)):
        if s.endswith(suf) and len(s) > len(suf):
            mult, s = f, s[:-len(suf)]; break
    s = s.replace("j","j")
    try:
        return complex(s.replace("i","j")) * mult if "j" in s else complex(float(s)*mult)
    except ValueError:
        # 形如 j40 / -j10
        m = re.match(r"^([+-]?)j([\d.]+)$", s)
        if m: return complex(0, float(m.group(2)) * (-1 if m.group(1)=="-" else 1)) * mult
        m = re.match(r"^([+-]?[\d.]+)([+-])j([\d.]+)$", s)
        if m: return complex(float(m.group(1)), float(m.group(3))*(1 if m.group(2)=="+" else -1)) * mult
        return None

def load_input(path):
    """读 JSON 组件表或 SPICE 网表文本，返回元件列表 dict。"""
    text = open(path, encoding="utf-8").read()
    if path.endswith(".json") or text.lstrip().startswith("{"):
        data = json.loads(text)
        comps = data.get("components", data if isinstance(data, list) else [])
        out = []
        for c in comps:
            nodes = c.get("nodes") or [c.get("node_a"), c.get("node_b")]
            out.append({"id": c.get("id",""), "type": norm_type(c.get("type","unknown")),
                        "nodes": [norm_node(nodes[0]), norm_node(nodes[1])] if len(nodes)>=2 else [norm_node(nodes[0])],
                        "value": parse_value(c.get("value", c.get("value_text"))),
                        "confidence": c.get("confidence")})
        return out
    out = []  # SPICE 行: R1 1 2 10k
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("*",".")): continue
        parts = line.split()
        if len(parts) < 3: continue
        name = parts[0]
        out.append({"id": name, "type": norm_type(name[0]),
                    "nodes": [norm_node(parts[1]), norm_node(parts[2])],
                    "value": parse_value(parts[3]) if len(parts) > 3 else None,
                    "confidence": None})
    return out

def gt_components(cid):
    return [{"id": f"{t}{i+1}", "type": t, "nodes": [str(a), str(b)],
             "value": complex(v), "confidence": None}
            for i,(t,a,b,v) in enumerate(GROUND_TRUTH[cid])]

def solve_voltages(comps):
    """节点法(MNA)求节点电压；数值缺失或奇异返回 None。"""
    if any(c["value"] is None for c in comps if c["type"] in "RCLVI"):
        return None
    nodes = sorted({n for c in comps for n in c["nodes"] if n != "0"})
    idx = {n:i for i,n in enumerate(nodes)}
    vsrc = [c for c in comps if c["type"]=="V"]
    n, m = len(nodes), len(vsrc)
    if n == 0: return {}
    A = [[0j]*(n+m) for _ in range(n+m)]; z = [0j]*(n+m)
    def stamp(a,b,g):
        if a!="0": A[idx[a]][idx[a]] += g
        if b!="0": A[idx[b]][idx[b]] += g
        if a!="0" and b!="0":
            A[idx[a]][idx[b]] -= g; A[idx[b]][idx[a]] -= g
    for c in comps:
        a,b = c["nodes"][0], c["nodes"][1]
        if c["type"] in "RCL":
            zval = c["value"] if c["type"]=="R" else c["value"]
            if zval == 0: return None
            stamp(a,b,1/zval)
        elif c["type"]=="I":
            if a!="0": z[idx[a]] -= c["value"]
            if b!="0": z[idx[b]] += c["value"]
    for j,c in enumerate(vsrc):
        a,b = c["nodes"]
        if a!="0": A[idx[a]][n+j] += 1; A[n+j][idx[a]] += 1
        if b!="0": A[idx[b]][n+j] -= 1; A[n+j][idx[b]] -= 1
        z[n+j] = c["value"]
    # 高斯消元
    N = n+m
    M = [row[:] + [z[i]] for i,row in enumerate(A)]
    for col in range(N):
        piv = max(range(col,N), key=lambda r: abs(M[r][col]))
        if abs(M[piv][col]) < 1e-12: return None
        M[col], M[piv] = M[piv], M[col]
        for r in range(N):
            if r != col and M[r][col] != 0:
                f = M[r][col]/M[col][col]
                for k in range(col, N+1): M[r][k] -= f*M[col][k]
    return {node: M[idx[node]][N]/M[idx[node]][idx[node]] for node in nodes}

def match_score(gt, pred, node_map):
    """在节点映射下贪心匹配元件，返回 (匹配对列表, 类型对数)。"""
    used = set(); pairs = []
    for g in gt:
        ga, gb = node_map[g["nodes"][0]], node_map[g["nodes"][1]]
        best = None
        for i,p in enumerate(pred):
            if i in used or len(p["nodes"]) < 2: continue
            pa, pb = p["nodes"]
            same = (pa,pb)==(ga,gb)
            swapped = (pa,pb)==(gb,ga)
            if not (same or swapped): continue
            if g["type"] in ORDERED and swapped and not same:
                score = 1  # 位置对但极性反
            elif p["type"] == g["type"]:
                score = 3
                # 并联同类元件靠数值区分对应关系
                if p["value"] is not None and abs(p["value"]-g["value"]) <= max(1e-9, abs(g["value"])*0.01):
                    score = 4
            elif p["type"] == "UNKNOWN":
                score = 2
            else:
                score = 1
            if best is None or score > best[0]: best = (score, i, swapped and not same)
        if best:
            used.add(best[1]); pairs.append((g, pred[best[1]], best[0], best[2]))
    return pairs, used

def judge(image_id, pred):
    cid = image_id.split("-")[0].upper()
    gt = gt_components(cid)
    errors = []
    # C类开路测量线：额外 terminal/单端元件单独记，不参与拓扑
    stubs = [p for p in pred if p["type"]=="TERMINAL" or len(p["nodes"])<2]
    core = [p for p in pred if p not in stubs]
    measurement_note = ""
    if cid.startswith("C") and stubs:
        measurement_note = f"测量线误检×{len(stubs)}（单独记录）"
    elif stubs:
        errors.append("多检")
    gt_nodes = sorted({n for c in gt for n in c["nodes"] if n!="0"})
    pred_nodes = sorted({n for c in core for n in c["nodes"] if n!="0"})
    # 枚举节点映射（地固定），取匹配分最高者；预测节点可多于/少于标准
    best = None
    if len(pred_nodes) >= len(gt_nodes):
        mappings = [dict(zip(gt_nodes, perm)) for perm in itertools.permutations(pred_nodes, len(gt_nodes))]
    else:
        mappings = []
        for perm in itertools.permutations(gt_nodes, len(pred_nodes)):
            mp = {g: None for g in gt_nodes}
            for g,p in zip(perm, pred_nodes): mp[g] = p
            # 未映射的标准节点指向不存在的占位，必然匹配不上
            for g in gt_nodes:
                if mp[g] is None: mp[g] = f"__missing_{g}"
            mappings.append(mp)
    for mp in mappings:
        mp = dict(mp); mp["0"] = "0"
        pairs, used = match_score(gt, core, mp)
        score = sum(s for _,_,s,_ in pairs)
        if best is None or score > best[0]:
            best = (score, mp, pairs, used)
    _, node_map, pairs, used = best
    matched_gt = {id(g) for g,_,_,_ in pairs}
    # ① 元件检出
    missed = [g for g in gt if id(g) not in matched_gt]
    extra = [p for i,p in enumerate(core) if i not in used]
    type_confused = [(g,p) for g,p,s,_ in pairs if s==2 or (s==1 and p["type"]!=g["type"] and not _)]
    polarity_rev = [(g,p) for g,p,s,sw in pairs if sw and g["type"] in ORDERED]
    if missed: errors.append("漏检")
    if extra: errors.append("多检")
    if type_confused: errors.append("类型混淆")
    if polarity_rev: errors.append("极性/方向反")
    # 交叉并节点：C类中标准里不同的两个非地节点在预测里被并到同一节点
    if cid.startswith("C"):
        # 若最佳映射下仍有元件匹配不上且预测节点数少于标准，判交叉并节点
        if len(pred_nodes) < len(gt_nodes):
            errors.append("交叉并节点")
    if len(pred_nodes) > len(gt_nodes) and not extra:
        errors.append("连接点被拆")
    # ② 拓扑完全正确：全部匹配、类型全对、无极性反、无多余核心元件
    topology_ok = (not missed and not extra and not type_confused and not polarity_rev
                   and len(pairs)==len(gt))
    # ③ 数值
    value_ok = value_total = 0
    for g,p,s,sw in pairs:
        if p["value"] is None: continue
        value_total += 1
        if abs(p["value"]-g["value"]) <= max(1e-9, abs(g["value"])*0.01):
            value_ok += 1
    if value_total and value_ok < value_total:
        errors.append("数值读错")
    # ④ 仿真电压误差（预测数值齐全才算）
    volt_err = None
    pred_v = solve_voltages(core)
    if pred_v is not None:
        errs = []
        for gnode, exp in EXPECTED_V[cid].items():
            pnode = node_map.get(str(gnode))
            if pnode in pred_v:
                denom = abs(exp) if abs(exp) > 1e-9 else 1.0
                errs.append(abs(pred_v[pnode]-exp)/denom)
        if errs: volt_err = max(errs)
        if volt_err is not None and volt_err > 0.01 and topology_ok and value_ok==value_total:
            errors.append("仿真失败")
    return {
        "image": image_id, "detected": f"找全{len(pairs)}/{len(gt)}"
            + (f"，多报{len(extra)}" if extra else ""),
        "topology_ok": topology_ok,
        "values": f"{value_ok}/{value_total}" if value_total else "未测",
        "volt_err": volt_err, "errors": errors, "note": measurement_note,
    }

def fmt_row(r):
    ve = "未测" if r["volt_err"] is None else f"{r['volt_err']*100:.2f}%"
    err = "、".join(r["errors"]) if r["errors"] else "无"
    if r["note"]: err += f"；{r['note']}"
    return (f"| {r['image']} | {r['detected']} | {'是' if r['topology_ok'] else '否'} "
            f"| {r['values']} | {ve} | {err} |")

def summarize(rows, title):
    if not rows: return f"### {title}\n（无）\n"
    ok = sum(r["topology_ok"] for r in rows)
    errc = Counter(e for r in rows for e in r["errors"])
    lines = [f"### {title}", f"拓扑完全正确 {ok}/{len(rows)}",
             "错误分类计数：" + ("、".join(f"{k}×{v}" for k,v in errc.most_common()) or "无")]
    return "\n".join(lines) + "\n"

def report(results):
    head = ("| 图ID | ①元件检出 | ②拓扑完全正确 | ③数值读对 | ④仿真电压最大相对误差 | 错误分类 |\n"
            "|---|---|---|---|---|---|")
    printed = [r for r in results if r["image"].upper().endswith("-P")]
    hand = [r for r in results if r["image"].upper().endswith("-H")]
    other = [r for r in results if r not in printed and r not in hand]
    out = [head] + [fmt_row(r) for r in results] + [""]
    out.append(summarize(printed, "印刷版汇总"))
    out.append(summarize(hand, "手绘风格版汇总"))
    if other: out.append(summarize(other, "其他汇总"))
    return "\n".join(out)

# ---------------- 自测 ----------------
def self_test():
    cases = []
    def pred_of(cid, mutate=None):
        comps = gt_components(cid)
        # 节点与元件任意重排：节点改名、顺序打乱
        rename = {"0":"0","1":"x","2":"y","3":"z","4":"w"}
        for c in comps:
            c["nodes"] = [rename[n] for n in c["nodes"]]
        comps = comps[::-1]
        if mutate: mutate(comps)
        return comps
    # 1 编号任意重排仍判拓扑正确
    r = judge("A1-P", pred_of("A1")); cases.append(("重排判对", r["topology_ok"], r))
    # 2 交叉线被并节点判错：C1 把节点2与节点4并成同一节点
    def merge(comps):
        for c in comps:
            c["nodes"] = ["y" if n=="w" else n for n in c["nodes"]]
    r = judge("C1-P", pred_of("C1", merge))
    cases.append(("交叉并节点判错", not r["topology_ok"] and "交叉并节点" in r["errors"], r))
    # 3 电源极性反判错
    def flip(comps):
        for c in comps:
            if c["type"]=="V": c["nodes"] = c["nodes"][::-1]
    r = judge("A1-P", pred_of("A1", flip))
    cases.append(("极性反判错", not r["topology_ok"] and "极性/方向反" in r["errors"], r))
    # 4 漏检
    r = judge("B1-P", pred_of("B1", lambda cs: cs.pop()))
    cases.append(("漏检", not r["topology_ok"] and "漏检" in r["errors"], r))
    # 5 多检
    def extra(comps):
        comps.append({"id":"Rx","type":"R","nodes":["x","0"],"value":99,"confidence":0.5})
    r = judge("A1-P", pred_of("A1", extra))
    cases.append(("多检", not r["topology_ok"] and "多检" in r["errors"], r))
    # 6 电流源被认成未知
    def unknown(comps):
        for c in comps:
            if c["type"]=="I": c["type"]="UNKNOWN"
    r = judge("D1-P", pred_of("D1", unknown))
    cases.append(("电流源未知", not r["topology_ok"] and "类型混淆" in r["errors"], r))
    # 7 数值错但拓扑对，两层分开记
    def badval(comps):
        for c in comps:
            if c["type"]=="R": c["value"] = c["value"]*2; break
    r = judge("A1-P", pred_of("A1", badval))
    cases.append(("数值错拓扑对分开记", r["topology_ok"] and "数值读错" in r["errors"], r))
    # 8 C类开路测量线误检单独记、不算拓扑错误
    def stub(comps):
        comps.append({"id":"T1","type":"TERMINAL","nodes":["y"],"value":None,"confidence":0.6})
    r = judge("C1-H", pred_of("C1", stub))
    cases.append(("测量线误检单独记", r["topology_ok"] and "测量线误检" in r["note"], r))
    # 9 数值记法解析
    ok = (parse_value("10k")==10000 and parse_value("1Meg")==1e6
          and parse_value("j40")==40j and parse_value("-j10")==-10j
          and abs(parse_value("10∠30°")-(8.660254+5j))<1e-5)
    cases.append(("数值记法解析", ok, {}))
    all_ok = True
    for name, ok, r in cases:
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  -> {fmt_row(r)}" if r else ""))
        all_ok &= bool(ok)
    print("自测全部通过" if all_ok else "自测有失败")
    return 0 if all_ok else 1

def main():
    ap = argparse.ArgumentParser(description="网表自动判定（用法见文件头注释）")
    ap.add_argument("--image"); ap.add_argument("--input")
    ap.add_argument("--batch"); ap.add_argument("--out")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.self_test:
        return self_test()
    results = []
    if args.batch:
        for name in sorted(os.listdir(args.batch)):
            sub = os.path.join(args.batch, name)
            if not os.path.isdir(sub): continue
            for fn in ("components.json", "netlist.txt", "result.json"):
                p = os.path.join(sub, fn)
                if os.path.exists(p):
                    results.append(judge(name, load_input(p))); break
    elif args.image and args.input:
        results.append(judge(args.image, load_input(args.input)))
    else:
        ap.print_help(); return 2
    text = report(results)
    if args.out:
        open(args.out, "w", encoding="utf-8").write(text + "\n")
    print(text)
    return 0

if __name__ == "__main__":
    sys.exit(main())
