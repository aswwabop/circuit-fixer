#!/usr/bin/env node
/* 纠错闭环验收：夹具 10/10 + 真实评测 raw 10 张失败图 + 无 API 人工填值仿真。
   用法: node test_correction.js [--json]   (--json 时额外输出纠错后元件 JSON 供外部判定脚本复核) */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("./correction-core.js");
global.window = {};
require("./correction-presets.js");
const PRESETS = global.window.CORRECTION_PRESETS;

// 标准答案（与评测判定口径一致）：[类型, 节点A, 节点B, 数值]，V 的 A 为 +，I 方向 A->B，地=0
const GT = {
  A1: [["V","1","0",12],["R","1","2",2],["R","2","0",6],["R","2","0",3]],
  A2: [["V","1","0",10],["R","1","2",5],["R","2","3",10],["R","3","0",10],["R","2","0",20]],
  C1: [["V","1","0",12],["R","1","2",4],["R","2","0",8],["V","3","0",6],["R","3","4",2],["R","4","0",4]],
  C2: [["V","1","0",20],["R","1","2",5],["R","2","0",15],["V","3","0",9],["R","3","4",3],["R","4","0",6]],
  D1: [["V","1","0",10],["R","1","2",5],["R","2","0",10],["I","2","0",1]],
  D2: [["V","1","0",12],["R","1","2",4],["R","2","0",6],["I","0","2",2]],
  E1: [["V","1","0",10],["R","1","2",30],["L","2","3","j40"],["C","3","0","-j10"]]
};
const EXPECTED_V = {
  A1: {"1":12,"2":6}, A2: {"1":10,"2":6.666667,"3":3.333333},
  C1: {"1":12,"2":8,"3":6,"4":4}, C2: {"1":20,"2":15,"3":9,"4":6},
  D1: {"1":10,"2":3.333333}, D2: {"1":12,"2":12},
  E1: {"1":10,"2":{re:5,im:5},"3":{re:-1.666667,im:-1.666667}}
};
const UNDIRECTED = new Set(["R","C","L"]);

function permutations(arr, k) {
  if (k === 0) return [[]];
  const out = [];
  arr.forEach((v, i) => {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    permutations(rest, k - 1).forEach(p => out.push([v].concat(p)));
  });
  return out;
}
/* 拓扑匹配：地固定，其余节点双射映射；返回 GT节点->预测节点 映射或 null */
function matchTopology(cid, comps) {
  const gt = GT[cid].map(([type, a, b, value]) => ({ type, nodes: [a, b], value }));
  const coreComps = comps.filter(c => c.type !== "TERMINAL");
  if (coreComps.length !== gt.length) return null;
  const gtNodes = [...new Set(gt.flatMap(c => c.nodes).filter(n => n !== "0"))];
  const predNodes = [...new Set(coreComps.flatMap(c => c.nodes).filter(n => n !== "0"))];
  if (predNodes.length !== gtNodes.length) return null;
  for (const perm of permutations(predNodes, gtNodes.length)) {
    const map = { "0": "0" };
    gtNodes.forEach((n, i) => { map[n] = perm[i]; });
    const used = new Set();
    let ok = true;
    for (const g of gt) {
      const ga = map[g.nodes[0]], gb = map[g.nodes[1]];
      const idx = coreComps.findIndex((p, i) => !used.has(i) && p.type === g.type &&
        ((p.nodes[0] === ga && p.nodes[1] === gb) ||
         (UNDIRECTED.has(g.type) && p.nodes[0] === gb && p.nodes[1] === ga)) &&
        valueClose(p.valueText, g.value));
      if (idx < 0) { ok = false; break; }
      used.add(idx);
    }
    if (ok) return map;
  }
  return null;
}
function valueClose(text, expected) {
  const got = core.parseValue(text);
  const exp = core.parseValue(String(expected));
  if (!got || !exp) return false;
  const denom = Math.max(Math.hypot(exp.re, exp.im), 1e-9);
  return Math.hypot(got.re - exp.re, got.im - exp.im) / denom <= 0.01;
}
function simError(cid, state, map) {
  const { voltages } = core.solve(state);
  let maxErr = 0;
  for (const [gnode, exp] of Object.entries(EXPECTED_V[cid])) {
    const got = voltages[map[gnode]];
    if (!got) return Infinity;
    const e = typeof exp === "number" ? { re: exp, im: 0 } : exp;
    const denom = Math.max(Math.hypot(e.re, e.im), 1e-9);
    maxErr = Math.max(maxErr, Math.hypot(got.re - e.re, got.im - e.im) / denom);
  }
  return maxErr;
}

let failures = 0;
function check(name, cond, detail) {
  console.log((cond ? "PASS" : "FAIL") + "  " + name + (detail ? "  " + detail : ""));
  if (!cond) failures++;
}
const corrected = {};

/* ---- 单元：数值记法 ---- */
check("parseValue 记法", core.parseValue("1M").re === 0.001 && core.parseValue("1Meg").re === 1e6 &&
  core.parseValue("j40").im === 40 && core.parseValue("-j10").im === -10 &&
  core.parseValue("10k").re === 10000 && core.parseValue("abc") === null && core.parseValue("") === null);

/* ---- 夹具 10/10 ---- */
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "correction_fixtures.json"), "utf8")).fixtures;
let fixtureTopoOps = 0;
for (const fx of fixtures) {
  let state = core.adaptFixtureRaw(fx.raw, fx.image);
  const before = matchTopology(fx.image.split("-")[0], state.components);
  for (const op of fx.ops) {
    if (op.op === "set_type") state = core.applyOp(state, { op: op.op, id: op.id, type: op.type, valueText: String(op.value) });
    else if (op.op === "set_nodes") state = core.applyOp(state, { op: op.op, id: op.id, nodes: op.nodes });
    else if (op.op === "add") state = core.applyOp(state, { op: op.op, component: { type: op.component.type, nodes: op.component.nodes, valueText: String(op.component.value) } });
    else if (op.op === "delete") state = core.applyOp(state, { op: op.op, id: op.id });
    else if (op.op === "split_node") state = core.applyOp(state, { op: op.op, node: op.node, newNode: op.new_node, move: op.move });
    if (op.op !== "delete") fixtureTopoOps++;
  }
  const cid = fx.image.split("-")[0];
  const map = matchTopology(cid, state.components);
  const v = core.validate(state);
  const err = map ? simError(cid, state, map) : Infinity;
  check("夹具 " + fx.image, !before && !!map && v.ok && err <= 0.01,
    "纠错前拓扑错=" + !before + " 纠错后拓扑对=" + !!map + " 校验=" + v.ok + " 仿真最大误差=" + (err * 100).toFixed(2) + "%");
  corrected["fixture:" + fx.image] = state.components;
}
check("夹具拓扑纠错处数", fixtureTopoOps === 17, "共 " + fixtureTopoOps + " 处（删 terminal 不计）");

/* ---- 真实 raw 10 张失败图（界面等价操作） ---- */
const setV = (id, valueText) => ({ op: "set_value", id, valueText });
const REAL_OPS = {
  "D1-P": [{ op: "set_type", id: "UN1", type: "I", valueText: "1" }, setV("V1", "10"), setV("R2", "5"), setV("R1", "10")],
  "D1-H": [{ op: "set_type", id: "UN1", type: "I", valueText: "1" }, setV("V1", "10"), setV("R2", "5"), setV("R1", "10")],
  // 真实 raw 里 D2 的 UN1 是 2->0，与标准方向 0->2 相反，改类型后还必须翻转方向（夹具重构版无此步）
  "D2-P": [{ op: "set_type", id: "UN1", type: "I", valueText: "2" }, { op: "flip", id: "UN1" }, setV("V1", "12"), setV("R2", "4"), setV("R1", "6")],
  "D2-H": [{ op: "set_type", id: "UN1", type: "I", valueText: "2" }, { op: "flip", id: "UN1" }, setV("V1", "12"), setV("R2", "4"), setV("R1", "6")],
  // E1：stats 只有 1 个电阻计数差占位，L/C 连计数都没有，3 个元件均为人工补录
  "E1-P": [{ op: "add", placeholderId: "ph_R_1", component: { type: "R", nodes: ["1", "2"], valueText: "30" } },
           { op: "add", component: { type: "L", nodes: ["2", "3"], valueText: "j40" } },
           { op: "add", component: { type: "C", nodes: ["3", "0"], valueText: "-j10" } }, setV("V1", "10")],
  "E1-H": [{ op: "add", placeholderId: "ph_R_1", component: { type: "R", nodes: ["1", "2"], valueText: "30" } },
           { op: "add", component: { type: "L", nodes: ["2", "3"], valueText: "j40" } },
           { op: "add", component: { type: "C", nodes: ["3", "0"], valueText: "-j10" } }, setV("V1", "10")],
  // A2：2 个计数差占位电阻人工补录（真实输出没有那两个电阻的身份/位置）
  "A2-P": [{ op: "add", placeholderId: "ph_R_1", component: { type: "R", nodes: ["2", "3"], valueText: "10" } },
           { op: "add", placeholderId: "ph_R_2", component: { type: "R", nodes: ["3", "0"], valueText: "10" } },
           setV("V1", "10"), setV("R2", "5"), setV("R1", "20")],
  "A2-H": [{ op: "add", placeholderId: "ph_R_1", component: { type: "R", nodes: ["2", "3"], valueText: "10" } },
           { op: "add", placeholderId: "ph_R_2", component: { type: "R", nodes: ["3", "0"], valueText: "10" } },
           setV("V1", "10"), setV("R2", "5"), setV("R1", "20")],
  "C1-H": [{ op: "split_node", node: "2", move: [{ id: "V2", end: 0 }, { id: "R3", end: 0 }] },
           { op: "delete", id: "N1" },
           setV("V1", "12"), setV("V2", "6"), setV("R4", "4"), setV("R2", "8"), setV("R3", "2"), setV("R1", "4")],
  // C2-H 真实 raw 比夹具多一步：网表里多一个挂在并错节点上的电阻，须改两端节点挪到 4-0，
  // 计数差占位的 1 个电阻补 3-4；夹具重构版是拆分+补漏检共 2 处，真实数据需 3 处。
  "C2-H": [{ op: "split_node", node: "2", move: [{ id: "V2", end: 0 }] },
           { op: "set_nodes", id: "R1", nodes: ["4", "0"] },
           { op: "add", placeholderId: "ph_R_1", component: { type: "R", nodes: ["3", "4"], valueText: "3" } },
           { op: "delete", id: "N1" },
           setV("V1", "20"), setV("V2", "9"), setV("R3", "5"), setV("R2", "15"), setV("R1", "6")]
};
let realTopoOps = 0;
for (const [image, ops] of Object.entries(REAL_OPS)) {
  let state = core.adaptRealOutput(PRESETS[image], image);
  const cid = image.split("-")[0];
  const before = matchTopology(cid, state.components);
  for (const op of ops) {
    state = core.applyOp(state, op);
    if (op.op !== "delete" && op.op !== "set_value") realTopoOps++;
  }
  const map = matchTopology(cid, state.components);
  const v = core.validate(state);
  const err = map ? simError(cid, state, map) : Infinity;
  check("真实raw " + image, !before && !!map && v.ok && err <= 0.01,
    "纠错后拓扑对=" + !!map + " 校验=" + v.ok + (v.ok ? "" : " " + v.errors.join(";")) + " 仿真最大误差=" + (err * 100).toFixed(2) + "%");
  corrected["real:" + image] = state.components;
}
console.log("真实 raw 拓扑纠错操作共 " + realTopoOps + " 步（含 D2 两张的方向翻转、C2-H 的额外改节点；删 terminal 与填值不计）");

/* ---- 无 API 人工填值闭环冒烟：A1-P 只填值不纠错 ---- */
let a1 = core.adaptRealOutput(PRESETS["A1-P"], "A1-P");
a1 = core.applyOp(a1, setV("V1", "12"));
a1 = core.applyOp(a1, setV("R3", "2"));
a1 = core.applyOp(a1, setV("R1", "6"));
a1 = core.applyOp(a1, setV("R2", "3"));
const a1v = core.solve(a1).voltages;
check("A1-P 人工填值仿真", Math.abs(a1v["2"].re - 6) < 1e-9 && Math.abs(a1v["2"].im) < 1e-9,
  "节点2电压=" + core.formatComplex(a1v["2"]) + "V（期望 6V）");
check("网表生成", core.netlist(a1).includes("V1 1 0 12") && core.netlist(a1).trim().endsWith(".end"));

/* ---- 校验拦截 ---- */
const bad = core.adaptRealOutput(PRESETS["D1-P"], "D1-P");
check("校验拦截未纠错状态", !core.validate(bad).ok && core.pendingItems(bad).some(p => p.kind === "unknown"));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(corrected, null, 1));
}
console.log(failures === 0 ? "全部通过" : failures + " 项失败");
process.exit(failures === 0 ? 0 : 1);
