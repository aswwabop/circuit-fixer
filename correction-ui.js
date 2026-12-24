(function () {
  "use strict";

  function init() {
    var core = window.CorrectionCore;
    if (!core) return;

    var $ = function (selector) { return document.querySelector(selector); };
    var presetSelect = $("#corrPreset");
    var jsonInput = $("#corrJson");
    var loadJsonButton = $("#corrLoadJson");
    var undoButton = $("#corrUndo");
    var statusEl = $("#corrStatus");
    var pendingEl = $("#corrPending");
    var componentsEl = $("#corrComponents");
    var nodeListEl = $("#corrNodeList");
    var addTypeEl = $("#addType");
    var addNodeAEl = $("#addNodeA");
    var addNodeBEl = $("#addNodeB");
    var addValueEl = $("#addValue");
    var addButton = $("#addComponent");
    var splitNodeEl = $("#splitNode");
    var splitEndpointsEl = $("#splitEndpoints");
    var splitApplyButton = $("#splitApply");
    var netlistEl = $("#corrNetlist");
    var simulateButton = $("#corrSimulate");
    var simResultEl = $("#corrSimResult");
    var downloadButton = $("#corrDownload");
    var copyButton = $("#corrCopy");

    var state = null;
    var undoStack = [];
    var pendingPlaceholderId = null;
    var presets = window.CORRECTION_PRESETS || {};

    function escapeHTML(value) {
      return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function setStatus(message, kind) {
      if (!statusEl) return;
      statusEl.textContent = message || "";
      statusEl.classList.remove("corr-ok", "corr-err");
      if (kind) statusEl.classList.add(kind);
    }

    function typeLabel(type) {
      return (core.TYPE_LABELS && core.TYPE_LABELS[type]) || type || "未知";
    }

    function valuePlaceholder(type) {
      if (type === "R") return "数值（Ω）";
      if (type === "C" || type === "L") return "数值（Ω/jΩ）";
      if (type === "V") return "数值（V）";
      if (type === "I") return "数值（A）";
      return "数值";
    }

    function makeOption(value, text) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      return option;
    }

    function ensureAddTypes() {
      if (!addTypeEl || addTypeEl.options.length) return;
      ["R", "C", "L", "V", "I"].forEach(function (type) {
        addTypeEl.appendChild(makeOption(type, typeLabel(type)));
      });
    }

    function pushAndApply(op) {
      if (!state) return;
      try {
        var next = core.applyOp(state, op);
        undoStack.push(state);
        if (undoStack.length > 50) undoStack.shift();
        state = next;
        render();
      } catch (error) {
        setStatus(error && error.message ? error.message : String(error), "corr-err");
      }
    }

    function componentById(id) {
      return state && state.components.find(function (component) {
        return String(component.id) === String(id);
      });
    }

    function renderPending() {
      if (!pendingEl) return;
      pendingEl.replaceChildren();
      var items = core.pendingItems(state) || [];
      items.forEach(function (item) {
        var li = document.createElement("li");
        var label = document.createElement("span");
        label.textContent = item.label == null ? "" : String(item.label);
        li.appendChild(label);

        if (item.kind === "unknown") {
          var convert = document.createElement("button");
          convert.type = "button";
          convert.textContent = "改成电流源";
          convert.dataset.action = "unknown-to-current";
          convert.dataset.id = item.id;
          li.appendChild(convert);
        } else if (item.kind === "terminal") {
          var remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "删除";
          remove.dataset.action = "delete-component";
          remove.dataset.id = item.id;
          li.appendChild(remove);
        } else if (item.kind === "placeholder") {
          var fill = document.createElement("button");
          fill.type = "button";
          fill.textContent = "补录";
          fill.dataset.action = "fill-placeholder";
          fill.dataset.id = item.id;
          fill.dataset.type = item.type || "";
          li.appendChild(fill);
        }
        pendingEl.appendChild(li);
      });
    }

    function renderComponents() {
      if (!componentsEl) return;
      componentsEl.replaceChildren();

      var table = document.createElement("table");
      var thead = document.createElement("thead");
      var headerRow = document.createElement("tr");
      ["编号", "类型", "节点A", "节点B", "数值", "方向说明", "操作"].forEach(function (title) {
        var th = document.createElement("th");
        th.textContent = title;
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);
      table.appendChild(thead);

      var tbody = document.createElement("tbody");
      var names = core.designators(state) || {};
      (state.components || []).forEach(function (component) {
        var row = document.createElement("tr");
        row.dataset.id = component.id;
        if (component.type === "UNKNOWN" || !String(component.valueText || "").trim()) {
          row.classList.add("corr-bad");
        }
        if (component.type === "TERMINAL") row.classList.add("corr-warn");

        var idCell = document.createElement("td");
        idCell.textContent = names[component.id] || component.designator || String(component.id);
        row.appendChild(idCell);

        var typeCell = document.createElement("td");
        var typeSelect = document.createElement("select");
        typeSelect.dataset.field = "type";
        typeSelect.dataset.id = component.id;
        ["R", "C", "L", "V", "I", "UNKNOWN", "TERMINAL"].forEach(function (type) {
          var option = makeOption(type, typeLabel(type));
          option.selected = component.type === type;
          typeSelect.appendChild(option);
        });
        typeCell.appendChild(typeSelect);
        row.appendChild(typeCell);

        [0, 1].forEach(function (end) {
          var cell = document.createElement("td");
          var input = document.createElement("input");
          input.type = "text";
          input.value = component.nodes && component.nodes[end] != null ? component.nodes[end] : "";
          input.setAttribute("list", "corrNodeList");
          input.dataset.field = end === 0 ? "nodeA" : "nodeB";
          input.dataset.id = component.id;
          cell.appendChild(input);
          row.appendChild(cell);
        });

        var valueCell = document.createElement("td");
        var valueInput = document.createElement("input");
        valueInput.type = "text";
        valueInput.value = component.valueText == null ? "" : component.valueText;
        valueInput.placeholder = valuePlaceholder(component.type);
        valueInput.dataset.field = "value";
        valueInput.dataset.id = component.id;
        valueCell.appendChild(valueInput);
        row.appendChild(valueCell);

        var directionCell = document.createElement("td");
        directionCell.textContent = component.type === "V"
          ? "电压源 +→−"
          : component.type === "I"
            ? "电流源 " + String(component.nodes && component.nodes[0] || "") + "→" + String(component.nodes && component.nodes[1] || "")
            : "";
        row.appendChild(directionCell);

        var actionCell = document.createElement("td");
        var flipButton = document.createElement("button");
        flipButton.type = "button";
        flipButton.textContent = "翻转";
        flipButton.dataset.action = "flip";
        flipButton.dataset.id = component.id;
        actionCell.appendChild(flipButton);

        var deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.textContent = "删除";
        deleteButton.dataset.action = "delete-component";
        deleteButton.dataset.id = component.id;
        actionCell.appendChild(deleteButton);
        row.appendChild(actionCell);

        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      componentsEl.appendChild(table);
    }

    function renderNodes() {
      var nodes = core.nodesOf(state) || [];
      if (nodeListEl) {
        nodeListEl.replaceChildren();
        nodes.forEach(function (node) {
          nodeListEl.appendChild(makeOption(String(node), String(node)));
        });
      }

      if (splitNodeEl) {
        var previous = splitNodeEl.value;
        splitNodeEl.replaceChildren();
        nodes.forEach(function (node) {
          splitNodeEl.appendChild(makeOption(String(node), String(node)));
        });
        if (nodes.some(function (node) { return String(node) === previous; })) {
          splitNodeEl.value = previous;
        }
      }
      renderSplitEndpoints();
    }

    function renderSplitEndpoints() {
      if (!splitEndpointsEl) return;
      splitEndpointsEl.replaceChildren();
      if (!state || !splitNodeEl) return;
      var selectedNode = splitNodeEl.value;
      (state.components || []).forEach(function (component) {
        (component.nodes || []).forEach(function (node, end) {
          if (String(node) !== String(selectedNode)) return;
          var label = document.createElement("label");
          var checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.dataset.id = component.id;
          checkbox.dataset.end = String(end);
          label.appendChild(checkbox);
          label.appendChild(document.createTextNode(
            (core.designators(state)[component.id] || component.designator || component.id) +
            " 第" + (end + 1) + "端"
          ));
          splitEndpointsEl.appendChild(label);
          splitEndpointsEl.appendChild(document.createElement("br"));
        });
      });
    }

    function renderValidation() {
      var result;
      try {
        result = core.validate(state);
      } catch (error) {
        result = { ok: false, errors: [error.message || String(error)] };
      }
      if (simulateButton) simulateButton.disabled = !result.ok;
      if (result.ok) {
        setStatus("校验通过，可以进行本地仿真。", "corr-ok");
      } else {
        var errors = result.errors || [];
        setStatus(errors.slice(0, 3).join("；") || "校验未通过。", "corr-err");
      }
    }

    function render() {
      if (!state) return;
      renderPending();
      renderComponents();
      renderNodes();
      if (netlistEl) netlistEl.textContent = core.netlist(state) || "";
      renderValidation();
    }

    function loadRaw(raw, imageId) {
      state = core.adaptRealOutput(raw, imageId);
      undoStack = [];
      pendingPlaceholderId = null;
      if (simResultEl) simResultEl.replaceChildren();
      render();
    }

    if (presetSelect) {
      presetSelect.replaceChildren();
      Object.keys(presets).sort(function (a, b) {
        return a.localeCompare(b, undefined, { numeric: true });
      }).forEach(function (id) {
        presetSelect.appendChild(makeOption(id, id));
      });
      if (presetSelect.options.length) {
        var initialId = Object.prototype.hasOwnProperty.call(presets, "A1-P")
          ? "A1-P"
          : presetSelect.options[0].value;
        presetSelect.value = initialId;
      }
    }

    ensureAddTypes();

    if (presetSelect) {
      presetSelect.addEventListener("change", function () {
        if (!Object.prototype.hasOwnProperty.call(presets, presetSelect.value)) return;
        try {
          loadRaw(presets[presetSelect.value], presetSelect.value);
        } catch (error) {
          setStatus(error.message || String(error), "corr-err");
        }
      });
    }

    if (loadJsonButton) {
      loadJsonButton.addEventListener("click", function () {
        var raw;
        try {
          raw = JSON.parse(jsonInput ? jsonInput.value : "");
        } catch (error) {
          setStatus("JSON 解析失败：" + (error.message || String(error)), "corr-err");
          return;
        }
        var imageId = "JSON";
        if (raw && typeof raw === "object" && !Array.isArray(raw) &&
            !("elapsed" in raw) && !("stats" in raw) && !("netlist" in raw) &&
            !("layout" in raw) && !("crossings" in raw) && !("messages" in raw)) {
          var keys = Object.keys(raw);
          if (keys.length) {
            imageId = keys[0];
            raw = raw[imageId];
          }
        }
        try {
          loadRaw(raw, imageId);
          setStatus("已载入 " + imageId + " 的真实输出。", "corr-ok");
        } catch (error) {
          setStatus(error.message || String(error), "corr-err");
        }
      });
    }

    if (undoButton) {
      undoButton.addEventListener("click", function () {
        if (!undoStack.length) return;
        state = undoStack.pop();
        pendingPlaceholderId = null;
        render();
      });
    }

    if (componentsEl) {
      componentsEl.addEventListener("change", function (event) {
        var target = event.target;
        var id = target.dataset.id;
        var field = target.dataset.field;
        var component = componentById(id);
        if (!component || !field) return;

        if (field === "type") {
          pushAndApply({ op: "set_type", id: id, type: target.value });
        } else if (field === "value") {
          pushAndApply({ op: "set_value", id: id, valueText: target.value });
        } else if (field === "nodeA" || field === "nodeB") {
          var nodes = (component.nodes || []).slice();
          nodes[field === "nodeA" ? 0 : 1] = target.value;
          pushAndApply({ op: "set_nodes", id: id, nodes: nodes });
        }
      });

      componentsEl.addEventListener("click", function (event) {
        var button = event.target.closest("button[data-action]");
        if (!button) return;
        var id = button.dataset.id;
        if (button.dataset.action === "flip") {
          pushAndApply({ op: "flip", id: id });
        } else if (button.dataset.action === "delete-component") {
          pushAndApply({ op: "delete", id: id });
        }
      });
    }

    if (pendingEl) {
      pendingEl.addEventListener("click", function (event) {
        var button = event.target.closest("button[data-action]");
        if (!button) return;
        var id = button.dataset.id;
        if (button.dataset.action === "unknown-to-current") {
          pushAndApply({ op: "set_type", id: id, type: "I" });
          var input = componentsEl && componentsEl.querySelector(
            'input[data-field="value"][data-id="' + CSS.escape(String(id)) + '"]'
          );
          if (input) input.focus();
        } else if (button.dataset.action === "delete-component") {
          pushAndApply({ op: "delete", id: id });
        } else if (button.dataset.action === "fill-placeholder") {
          pendingPlaceholderId = id;
          if (addTypeEl && button.dataset.type) addTypeEl.value = button.dataset.type;
          if (addNodeAEl) addNodeAEl.focus();
        }
      });
    }

    if (addButton) {
      addButton.addEventListener("click", function () {
        var a = addNodeAEl ? addNodeAEl.value.trim() : "";
        var b = addNodeBEl ? addNodeBEl.value.trim() : "";
        var value = addValueEl ? addValueEl.value.trim() : "";
        if (!a || !b || a === b || !value) {
          setStatus("新增元件要求两端节点非空且不同，数值也不能为空。", "corr-err");
          return;
        }
        var component = {
          type: addTypeEl ? addTypeEl.value : "R",
          nodes: [a, b],
          valueText: value
        };
        pushAndApply({ op: "add",
          component: component,
          placeholderId: pendingPlaceholderId || undefined
        });
        pendingPlaceholderId = null;
        if (addValueEl) addValueEl.value = "";
      });
    }

    if (splitNodeEl) splitNodeEl.addEventListener("change", renderSplitEndpoints);

    if (splitApplyButton) {
      splitApplyButton.addEventListener("click", function () {
        var checked = splitEndpointsEl
          ? Array.prototype.slice.call(splitEndpointsEl.querySelectorAll('input[type="checkbox"]:checked'))
          : [];
        if (!checked.length) {
          setStatus("请至少勾选一个要移动的端点。", "corr-err");
          return;
        }
        var move = checked.map(function (checkbox) {
          return { id: checkbox.dataset.id, end: Number(checkbox.dataset.end) };
        });
        var oldState = state;
        pushAndApply({ op: "split_node",
          node: splitNodeEl ? splitNodeEl.value : "",
          move: move
        });
        if (state !== oldState) {
          var moved = componentById(move[0].id);
          var newNode = moved && moved.nodes ? moved.nodes[move[0].end] : "";
          setStatus("已拆分节点，新节点号：" + newNode, "corr-ok");
        }
      });
    }

    if (simulateButton) {
      simulateButton.addEventListener("click", function () {
        if (!state) return;
        try {
          var result = core.solve(state);
          if (!simResultEl) return;
          simResultEl.replaceChildren();
          var note = document.createElement("p");
          note.textContent = "无 API，本地求解结果。";
          simResultEl.appendChild(note);
          var table = document.createElement("table");
          var head = document.createElement("tr");
          ["节点", "复数电压", "幅值", "相角°"].forEach(function (text) {
            var th = document.createElement("th");
            th.textContent = text;
            head.appendChild(th);
          });
          table.appendChild(head);
          Object.keys(result.voltages || {}).forEach(function (node) {
            var voltage = result.voltages[node];
            var row = document.createElement("tr");
            [node, core.formatComplex(voltage), voltage.mag, voltage.phaseDeg].forEach(function (value) {
              var td = document.createElement("td");
              td.textContent = String(value);
              row.appendChild(td);
            });
            table.appendChild(row);
          });
          simResultEl.appendChild(table);
        } catch (error) {
          if (simResultEl) simResultEl.textContent = "仿真失败：" + (error.message || String(error));
        }
      });
    }

    if (downloadButton) {
      downloadButton.addEventListener("click", function () {
        if (!state) return;
        var blob = new Blob([core.netlist(state) || ""], { type: "text/plain;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = "circuit.cir";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      });
    }

    if (copyButton) {
      copyButton.addEventListener("click", function () {
        var text = state ? core.netlist(state) || "" : "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(function () {
            setStatus("复制失败，请手动复制网表。", "corr-err");
          });
        } else {
          setStatus("当前环境无法访问剪贴板，请手动复制网表。", "corr-err");
        }
      });
    }

    if (presetSelect && presetSelect.value && Object.prototype.hasOwnProperty.call(presets, presetSelect.value)) {
      try {
        loadRaw(presets[presetSelect.value], presetSelect.value);
      } catch (error) {
        setStatus(error.message || String(error), "corr-err");
      }
    } else {
      render();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();