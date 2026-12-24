(function (root) {
  "use strict";

  const TYPE_LABELS = {
    R: "电阻",
    C: "电容",
    L: "电感",
    V: "电压源",
    I: "电流源",
    UNKNOWN: "未知元件",
    TERMINAL: "端子"
  };

  const NUMERIC_RE = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;
  const SUFFIXES = {
    T: 1e12,
    G: 1e9,
    MEG: 1e6,
    K: 1e3,
    M: 1e-3,
    U: 1e-6,
    N: 1e-9,
    P: 1e-12,
    F: 1e-15
  };

  function parseScalar(text) {
    const s = String(text).trim();
    if (!s) return null;

    const match = s.match(/^([+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?)([a-zA-Z]*)$/);
    if (!match) return null;

    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    const suffix = match[2].toUpperCase();
    if (!suffix) return value;
    if (Object.prototype.hasOwnProperty.call(SUFFIXES, suffix)) {
      return value * SUFFIXES[suffix];
    }
    return null;
  }

  function parseValue(text) {
    if (text == null) return null;
    const s = String(text).trim();
    if (!s) return null;

    const angle = s.match(/^(.+?)\s*∠\s*([+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?)(?:\s*°)?$/);
    if (angle) {
      const magnitude = parseScalar(angle[1]);
      const degrees = Number(angle[2]);
      if (magnitude == null || !Number.isFinite(degrees)) return null;
      const radians = degrees * Math.PI / 180;
      return {
        re: magnitude * Math.cos(radians),
        im: magnitude * Math.sin(radians)
      };
    }

    if (/^[+-]?j(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/i.test(s)) {
      const sign = s[0] === "-" ? -1 : 1;
      const body = s.replace(/^[+-]/, "").slice(1);
      const value = Number(body);
      return Number.isFinite(value) ? { re: 0, im: sign * value } : null;
    }

    if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?j$/i.test(s)) {
      const value = Number(s.slice(0, -1));
      return Number.isFinite(value) ? { re: 0, im: value } : null;
    }

    const complex = s.match(/^(.+?)([+-])((?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?(?:[a-zA-Z]*)?)j$/i);
    if (complex) {
      const re = parseScalar(complex[1]);
      const imAbs = parseScalar(complex[3]);
      if (re == null || imAbs == null) return null;
      return { re, im: complex[2] === "-" ? -imAbs : imAbs };
    }

    const real = parseScalar(s);
    return real == null ? null : { re: real, im: 0 };
  }

  function formatNumber(value) {
    if (Object.is(value, -0) || value === 0) return "0";
    return Number(value.toFixed(4)).toString();
  }

  function formatComplex(value) {
    const re = Number(value && value.re);
    const im = Number(value && value.im);
    if (!Number.isFinite(re) || !Number.isFinite(im)) return "";
    const real = formatNumber(re);
    if (Math.abs(im) < 0.00005) return real;
    const imaginary = formatNumber(Math.abs(im));
    if (Math.abs(re) < 0.00005) return (im < 0 ? "-" : "") + imaginary + "j";
    return real + (im < 0 ? "-" : "+") + imaginary + "j";
  }

  function mappedLayoutType(type) {
    const t = String(type == null ? "" : type).toUpperCase();
    if (t === "V" || t === "R" || t === "C" || t === "L" || t === "I") return t;
    if (t === "UN") return "UNKNOWN";
    if (t === "N") return "TERMINAL";
    return "UNKNOWN";
  }

  function normalizeNodes(nodes) {
    const result = Array.isArray(nodes) ? nodes.map(function (n) {
      return String(n == null ? "" : n);
    }) : [];
    while (result.length < 2) result.push("0");
    return result.slice(0, 2);
  }

  function uniqueId(base, used) {
    let id = String(base || "UNKNOWN");
    if (!used.has(id)) {
      used.add(id);
      return id;
    }
    let n = 2;
    while (used.has(id + "_" + n)) n += 1;
    id = id + "_" + n;
    used.add(id);
    return id;
  }

  function statType(key) {
    const k = String(key).toLowerCase();
    if (k === "resistor") return "R";
    if (k === "capacitor.unpolarized" || k === "capacitor") return "C";
    if (k === "inductor") return "L";
    if (k === "voltage.dc" || k === "voltage") return "V";
    if (k === "current.dc" || k === "current") return "I";
    if (k === "unknown") return "UNKNOWN";
    if (k === "terminal") return "TERMINAL";
    return null;
  }

  function adaptRealOutput(raw, imageId) {
    raw = raw && typeof raw === "object" ? raw : {};
    const layout = Array.isArray(raw.layout) ? raw.layout : [];
    const stats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
    const usedIds = new Set();
    const components = layout.map(function (entry) {
      const designator = Array.isArray(entry) ? String(entry[0] == null ? "" : entry[0]) : "";
      const type = mappedLayoutType(Array.isArray(entry) ? entry[1] : "");
      const nodes = normalizeNodes(Array.isArray(entry) ? entry[2] : []);
      return {
        id: uniqueId(designator || type, usedIds),
        designator: designator || type,
        type: type,
        nodes: nodes,
        valueText: "",
        source: "detector"
      };
    });

    const layoutCounts = {};
    components.forEach(function (component) {
      layoutCounts[component.type] = (layoutCounts[component.type] || 0) + 1;
    });

    const placeholders = [];
    const statCounts = {};
    Object.keys(stats).forEach(function (key) {
      const type = statType(key);
      const count = Number(stats[key]);
      if (!type || !Number.isFinite(count)) return;
      statCounts[type] = (statCounts[type] || 0) + count;
    });
    Object.keys(statCounts).forEach(function (type) {
      const diff = Math.floor(statCounts[type] - (layoutCounts[type] || 0));
      if (diff <= 0) return;
      for (let i = 1; i <= diff; i += 1) {
        placeholders.push({
          id: "ph_" + type + "_" + i,
          type: type,
          label: "检出计数比网表多 " + diff + " 个" + TYPE_LABELS[type] + "（" + type + "），位置未知，请人工补录"
        });
      }
    });

    return {
      imageId: imageId,
      components: components,
      placeholders: placeholders,
      stats: Object.assign({}, stats),
      crossings: Array.isArray(raw.crossings) ? raw.crossings.map(function (item) {
        return Object.assign({}, item);
      }) : [],
      messages: Array.isArray(raw.messages) ? raw.messages.slice() : [],
      nextManual: 1
    };
  }

  function adaptFixtureRaw(rawArray, imageId) {
    const used = new Set();
    const components = (Array.isArray(rawArray) ? rawArray : []).map(function (item, index) {
      item = item || {};
      const type = mappedLayoutType(item.type);
      const designator = String(item.id == null ? type + (index + 1) : item.id);
      let valueText = "";
      if (item.value != null) {
        valueText = typeof item.value === "string" ? item.value : String(item.value);
      }
      return {
        id: uniqueId(designator, used),
        designator: designator,
        type: type,
        nodes: normalizeNodes(item.nodes),
        valueText: valueText,
        source: "detector"
      };
    });
    return {
      imageId: imageId,
      components: components,
      placeholders: [],
      stats: {},
      crossings: [],
      messages: [],
      nextManual: 1
    };
  }

  function deepCopy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function typePrefix(type) {
    if (type === "UNKNOWN") return "UN";
    if (type === "TERMINAL") return "N";
    return type;
  }

  function nextDesignator(type, components) {
    const prefix = typePrefix(type);
    const used = new Set(components.map(function (c) { return String(c.designator || ""); }));
    let i = 1;
    while (used.has(prefix + i)) i += 1;
    return prefix + i;
  }

  function applyOp(state, op) {
    const next = deepCopy(state);
    if (!op || typeof op !== "object") throw new Error("无效操作");
    const kind = op.op;
    if (kind === "add") {
      const component = op.component || {};
      const type = mappedLayoutType(component.type);
      const id = "manual_" + next.nextManual;
      next.nextManual = Number(next.nextManual || 1) + 1;
      const created = {
        id: id,
        designator: nextDesignator(type, next.components),
        type: type,
        nodes: normalizeNodes(component.nodes),
        valueText: component.valueText == null ? "" : String(component.valueText),
        source: "manual"
      };
      next.components.push(created);
      if (op.placeholderId != null) {
        next.placeholders = next.placeholders.filter(function (p) {
          return p.id !== op.placeholderId;
        });
      }
      return next;
    }

    if (kind === "split_node") {
      const node = String(op.node);
      let newNode = op.newNode == null ? "" : String(op.newNode);
      if (!newNode) {
        const occupied = new Set();
        next.components.forEach(function (c) {
          c.nodes.forEach(function (n) { occupied.add(String(n)); });
        });
        let candidate = 1;
        while (occupied.has(String(candidate))) candidate += 1;
        newNode = String(candidate);
      }
      (Array.isArray(op.move) ? op.move : []).forEach(function (move) {
        const component = next.components.find(function (c) { return c.id === move.id; });
        const end = Number(move.end);
        if (!component || (end !== 0 && end !== 1)) throw new Error("split_node 元件或端点不存在");
        if (String(component.nodes[end]) !== node) throw new Error("split_node 端点节点不匹配");
        component.nodes[end] = newNode;
      });
      return next;
    }

    const component = next.components.find(function (c) { return c.id === op.id; });
    if (!component) throw new Error("元件不存在：" + String(op.id));
    if (kind === "set_type") {
      component.type = mappedLayoutType(op.type);
      if (Object.prototype.hasOwnProperty.call(op, "valueText")) {
        component.valueText = op.valueText == null ? "" : String(op.valueText);
      }
    } else if (kind === "set_nodes") {
      component.nodes = normalizeNodes(op.nodes);
    } else if (kind === "set_value") {
      component.valueText = op.valueText == null ? "" : String(op.valueText);
    } else if (kind === "flip") {
      const temp = component.nodes[0];
      component.nodes[0] = component.nodes[1];
      component.nodes[1] = temp;
    } else if (kind === "delete") {
      next.components = next.components.filter(function (c) { return c.id !== op.id; });
    } else {
      throw new Error("未知操作：" + String(kind));
    }
    return next;
  }

  function compareNodes(a, b) {
    if (a === "0") return b === "0" ? 0 : -1;
    if (b === "0") return 1;
    const na = Number(a);
    const nb = Number(b);
    const aNum = a.trim() !== "" && Number.isFinite(na);
    const bNum = b.trim() !== "" && Number.isFinite(nb);
    if (aNum && bNum) return na - nb || a.localeCompare(b);
    if (aNum) return -1;
    if (bNum) return 1;
    return a.localeCompare(b);
  }

  function nodesOf(state) {
    const nodes = new Set();
    (state.components || []).forEach(function (component) {
      (component.nodes || []).forEach(function (node) { nodes.add(String(node)); });
    });
    return Array.from(nodes).sort(compareNodes);
  }

  function pendingItems(state) {
    const result = [];
    (state.components || []).forEach(function (c) {
      if (c.type === "UNKNOWN") result.push({ kind: "unknown", id: c.id, label: "未知元件，可能是电流源，请确认类型" });
    });
    (state.components || []).forEach(function (c) {
      if (c.type === "TERMINAL") result.push({ kind: "terminal", id: c.id, label: "端子元件建议删除或确认" });
    });
    (state.placeholders || []).forEach(function (p) {
      result.push({ kind: "placeholder", id: p.id, type: p.type, label: p.label });
    });
    (state.components || []).forEach(function (c) {
      if (["R", "C", "L", "V", "I"].indexOf(c.type) !== -1 &&
          (!String(c.valueText == null ? "" : c.valueText).trim() ||
           (function () {
             const value = parseValue(c.valueText);
             return !value || (value.re === 0 && value.im === 0);
           })())) {
        result.push({ kind: "value", id: c.id, label: c.designator + " 缺少有效非零数值" });
      }
    });
    (state.crossings || []).forEach(function (crossing, index) {
      const confidence = Number(crossing && crossing.confidence);
      if (Number.isFinite(confidence) && confidence < 0.8) {
        result.push({
          kind: "crossing",
          id: crossing.id == null ? String(index) : String(crossing.id),
          label: "交叉置信度 " + Math.round(confidence * 100) + "%，请确认连通还是跨越"
        });
      }
    });
    return result;
  }

  function validate(state) {
    const errors = [];
    const warnings = [];
    const components = Array.isArray(state.components) ? state.components : [];
    if (components.length === 0) errors.push("没有元件");
    components.forEach(function (c) {
      if (c.type === "UNKNOWN") errors.push(c.designator + " 类型未知");
      if (c.type === "TERMINAL") errors.push(c.designator + " 是端子元件");
      if (["R", "C", "L", "V", "I"].indexOf(c.type) !== -1) {
        const value = parseValue(c.valueText);
        if (!value || (value.re === 0 && value.im === 0)) {
          errors.push(c.designator + " 数值为空、非法或为零");
        }
      }
      if (String(c.nodes[0]) === String(c.nodes[1])) {
        errors.push(c.designator + " 两端连接到同一节点");
      }
    });
    if (!nodesOf(state).includes("0")) errors.push("电路缺少地节点 0");
    if ((state.placeholders || []).length) errors.push("仍有未处理的待补录项");

    const degrees = {};
    components.forEach(function (c) {
      (c.nodes || []).forEach(function (node) {
        const n = String(node);
        degrees[n] = (degrees[n] || 0) + 1;
      });
    });
    Object.keys(degrees).sort(compareNodes).forEach(function (node) {
      if (node !== "0" && degrees[node] === 1) warnings.push("节点 " + node + " 是孤立节点（只连接一个端点）");
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function designators(state) {
    const result = {};
    const counts = {};
    (state.components || []).forEach(function (c) {
      const prefix = typePrefix(c.type);
      counts[prefix] = (counts[prefix] || 0) + 1;
      result[c.id] = prefix + counts[prefix];
    });
    return result;
  }

  function netlist(state) {
    const names = designators(state);
    const lines = (state.components || []).map(function (c) {
      const value = c.valueText == null || String(c.valueText) === "" ? "None" : String(c.valueText);
      return names[c.id] + " " + String(c.nodes[0]) + " " + String(c.nodes[1]) + " " + value;
    });
    lines.push(".end");
    return lines.join("\n");
  }

  function cAdd(a, b) { return { re: a.re + b.re, im: a.im + b.im }; }
  function cSub(a, b) { return { re: a.re - b.re, im: a.im - b.im }; }
  function cMul(a, b) { return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }; }
  function cDiv(a, b) {
    const d = b.re * b.re + b.im * b.im;
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  }

  function solve(state) {
    const checked = validate(state);
    if (!checked.ok) throw new Error(checked.errors[0]);
    const nodes = nodesOf(state).filter(function (n) { return n !== "0"; });
    const nodeIndex = new Map(nodes.map(function (n, i) { return [n, i]; }));
    const voltageSources = state.components.filter(function (c) { return c.type === "V"; });
    const size = nodes.length + voltageSources.length;
    const matrix = Array.from({ length: size }, function () {
      return Array.from({ length: size }, function () { return { re: 0, im: 0 }; });
    });
    const rhs = Array.from({ length: size }, function () { return { re: 0, im: 0 }; });

    function addA(row, col, value) {
      if (row == null || col == null) return;
      matrix[row][col] = cAdd(matrix[row][col], value);
    }
    function addY(a, b, y) {
      const ia = a === "0" ? null : nodeIndex.get(a);
      const ib = b === "0" ? null : nodeIndex.get(b);
      addA(ia, ia, y);
      addA(ib, ib, y);
      addA(ia, ib, { re: -y.re, im: -y.im });
      addA(ib, ia, { re: -y.re, im: -y.im });
    }

    state.components.forEach(function (c) {
      const a = String(c.nodes[0]);
      const b = String(c.nodes[1]);
      const value = parseValue(c.valueText);
      if (c.type === "R" || c.type === "C" || c.type === "L") {
        addY(a, b, cDiv({ re: 1, im: 0 }, value));
      } else if (c.type === "I") {
        const ia = a === "0" ? null : nodeIndex.get(a);
        const ib = b === "0" ? null : nodeIndex.get(b);
        if (ia != null) rhs[ia] = cSub(rhs[ia], value);
        if (ib != null) rhs[ib] = cAdd(rhs[ib], value);
      }
    });

    voltageSources.forEach(function (c, k) {
      const row = nodes.length + k;
      const ia = String(c.nodes[0]) === "0" ? null : nodeIndex.get(String(c.nodes[0]));
      const ib = String(c.nodes[1]) === "0" ? null : nodeIndex.get(String(c.nodes[1]));
      addA(ia, row, { re: 1, im: 0 });
      addA(ib, row, { re: -1, im: 0 });
      addA(row, ia, { re: 1, im: 0 });
      addA(row, ib, { re: -1, im: 0 });
      rhs[row] = parseValue(c.valueText);
    });

    for (let col = 0; col < size; col += 1) {
      let pivot = col;
      let best = 0;
      for (let row = col; row < size; row += 1) {
        const magnitude = Math.hypot(matrix[row][col].re, matrix[row][col].im);
        if (magnitude > best) {
          best = magnitude;
          pivot = row;
        }
      }
      if (best < 1e-12) throw new Error("电路奇异：矩阵不可逆");
      if (pivot !== col) {
        const tmpRow = matrix[col]; matrix[col] = matrix[pivot]; matrix[pivot] = tmpRow;
        const tmpRhs = rhs[col]; rhs[col] = rhs[pivot]; rhs[pivot] = tmpRhs;
      }
      const divisor = matrix[col][col];
      for (let j = col; j < size; j += 1) matrix[col][j] = cDiv(matrix[col][j], divisor);
      rhs[col] = cDiv(rhs[col], divisor);
      for (let row = 0; row < size; row += 1) {
        if (row === col) continue;
        const factor = matrix[row][col];
        if (Math.hypot(factor.re, factor.im) < 1e-18) continue;
        for (let j = col; j < size; j += 1) {
          matrix[row][j] = cSub(matrix[row][j], cMul(factor, matrix[col][j]));
        }
        rhs[row] = cSub(rhs[row], cMul(factor, rhs[col]));
      }
    }

    const voltages = {};
    nodes.forEach(function (node, index) {
      const v = rhs[index];
      voltages[node] = {
        re: v.re,
        im: v.im,
        mag: Math.hypot(v.re, v.im),
        phaseDeg: Math.atan2(v.im, v.re) * 180 / Math.PI
      };
    });
    return { voltages: voltages };
  }

  const api = {
    parseValue: parseValue,
    formatComplex: formatComplex,
    adaptRealOutput: adaptRealOutput,
    adaptFixtureRaw: adaptFixtureRaw,
    applyOp: applyOp,
    nodesOf: nodesOf,
    pendingItems: pendingItems,
    validate: validate,
    designators: designators,
    netlist: netlist,
    solve: solve,
    TYPE_LABELS: TYPE_LABELS
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.CorrectionCore = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));