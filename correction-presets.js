// 预置真实评测原始输出（CircuitVision 本地版，2026-12-23 实测）：A1-P 为正确示例，其余 10 张为拓扑失败图。
// 字段只有 elapsed/stats/netlist/layout/crossings/messages，无逐元件置信度与检测框。
window.CORRECTION_PRESETS = {
 "A1-P": {
  "elapsed": 18.65,
  "stats": {
   "voltage.dc": 1,
   "text": 4,
   "resistor": 3,
   "gnd": 1,
   "junction": 7
  },
  "netlist": "V1 1 0 None\nR1 2 0 None\nR2 2 0 None\nR3 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R3",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "A2-P": {
  "elapsed": 17.79,
  "stats": {
   "voltage.dc": 1,
   "resistor": 4,
   "text": 5,
   "gnd": 1,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "A2-H": {
  "elapsed": 19.55,
  "stats": {
   "voltage.dc": 1,
   "resistor": 4,
   "gnd": 1,
   "text": 5,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "C1-H": {
  "elapsed": 20.01,
  "stats": {
   "voltage.dc": 2,
   "resistor": 4,
   "text": 6,
   "gnd": 1,
   "junction": 10,
   "terminal": 1,
   "crossover": 1
  },
  "netlist": "V1 3 0 None\nV2 2 0 None\nR1 1 0 None\nR2 2 0 None\nR3 2 1 None\nR4 3 2 None\nN1 2 0 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "3",
     "0"
    ]
   ],
   [
    "V2",
    "V",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "1",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R3",
    "R",
    [
     "2",
     "1"
    ]
   ],
   [
    "R4",
    "R",
    [
     "3",
     "2"
    ]
   ],
   [
    "N1",
    "N",
    [
     "2",
     "0"
    ]
   ]
  ],
  "crossings": [
   {
    "status": "apart",
    "arms": 4,
    "confidence": 0.457,
    "images": {
     "drawing": "cross0_drawing",
     "wires": "cross0_wires",
     "nodes": "cross0_nodes"
    }
   }
  ],
  "messages": []
 },
 "C2-H": {
  "elapsed": 16.82,
  "stats": {
   "voltage.dc": 2,
   "text": 6,
   "resistor": 4,
   "gnd": 1,
   "terminal": 1,
   "junction": 10
  },
  "netlist": "V1 1 0 None\nV2 2 0 None\nR1 2 0 None\nR2 2 0 None\nR3 2 1 None\nN1 2 0 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "V2",
    "V",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R3",
    "R",
    [
     "2",
     "1"
    ]
   ],
   [
    "N1",
    "N",
    [
     "2",
     "0"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "D1-P": {
  "elapsed": 16.01,
  "stats": {
   "voltage.dc": 1,
   "resistor": 2,
   "unknown": 1,
   "text": 4,
   "gnd": 1,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nUN1 2 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "UN1",
    "UN",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "D1-H": {
  "elapsed": 15.15,
  "stats": {
   "voltage.dc": 1,
   "unknown": 1,
   "resistor": 2,
   "gnd": 1,
   "text": 4,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nUN1 2 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "UN1",
    "UN",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "D2-P": {
  "elapsed": 14.88,
  "stats": {
   "voltage.dc": 1,
   "unknown": 1,
   "resistor": 2,
   "text": 4,
   "gnd": 1,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nUN1 2 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "UN1",
    "UN",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "D2-H": {
  "elapsed": 15.39,
  "stats": {
   "voltage.dc": 1,
   "unknown": 1,
   "resistor": 2,
   "text": 4,
   "gnd": 1,
   "junction": 6
  },
  "netlist": "V1 1 0 None\nUN1 2 0 None\nR1 2 0 None\nR2 2 1 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ],
   [
    "UN1",
    "UN",
    [
     "2",
     "0"
    ]
   ],
   [
    "R1",
    "R",
    [
     "2",
     "0"
    ]
   ],
   [
    "R2",
    "R",
    [
     "2",
     "1"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "E1-P": {
  "elapsed": 16.23,
  "stats": {
   "voltage.dc": 1,
   "resistor": 1,
   "text": 2,
   "junction": 2
  },
  "netlist": "V1 1 0 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 },
 "E1-H": {
  "elapsed": 15.94,
  "stats": {
   "voltage.dc": 1,
   "resistor": 1,
   "text": 2,
   "junction": 2
  },
  "netlist": "V1 1 0 None",
  "layout": [
   [
    "V1",
    "V",
    [
     "1",
     "0"
    ]
   ]
  ],
  "crossings": [],
  "messages": []
 }
};
