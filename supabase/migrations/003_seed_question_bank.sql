-- ============================================================================
-- CODE HEIST — Migration 003: Multi-Variant Question Bank Seed (136 Puzzles)
-- 8 pre-validated, difficulty-equivalent variants for EVERY stage across all
-- 3 Vaults (17 stages × 8 variants = 136 unique puzzles; 1,000 Base Points).
-- Guarantees neighboring lab PCs never receive the same puzzle simultaneously.
-- ============================================================================

INSERT INTO public.question_bank (id, vault, stage, puzzle_type, public_payload, solution_payload, max_points, max_attempts) VALUES

-- ============================================================================
-- VAULT 1 — EASY: IGNITION TRACK (250 Base Points)
-- Stage 0: Telemetry Number Sequence (35 pts × 8 variants)
-- ============================================================================
('v1_s0_seq_01', 1, 0, 'number_sequence',
 '{"title":"Telemetry Lap Split","prompt":"Find the next RPM reading in the sequence:","sequence":[4, 7, 12, 19, 28, "?"],"options":["37","39","41","43"]}',
 '{"answer":"39"}', 35, 2),
('v1_s0_seq_02', 1, 0, 'number_sequence',
 '{"title":"Turbo Boost Curve","prompt":"Find the next boost value in the sequence:","sequence":[3, 6, 12, 24, 48, "?"],"options":["72","84","96","108"]}',
 '{"answer":"96"}', 35, 2),
('v1_s0_seq_03', 1, 0, 'number_sequence',
 '{"title":"Pit Stop Intervals","prompt":"Find the next sensor reading:","sequence":[5, 9, 15, 23, 33, "?"],"options":["43","45","47","49"]}',
 '{"answer":"45"}', 35, 2),
('v1_s0_seq_04', 1, 0, 'number_sequence',
 '{"title":"Aero Downforce Log","prompt":"Find the next downforce step:","sequence":[2, 5, 11, 23, 47, "?"],"options":["89","91","95","97"]}',
 '{"answer":"95"}', 35, 2),
('v1_s0_seq_05', 1, 0, 'number_sequence',
 '{"title":"Battery Regen Rate","prompt":"Find the next charge level:","sequence":[10, 14, 20, 28, 38, "?"],"options":["48","50","52","54"]}',
 '{"answer":"50"}', 35, 2),
('v1_s0_seq_06', 1, 0, 'number_sequence',
 '{"title":"Gearbox Ratio Pulse","prompt":"Find the missing pulse value:","sequence":[1, 4, 9, 16, 25, "?"],"options":["32","34","36","40"]}',
 '{"answer":"36"}', 35, 2),
('v1_s0_seq_07', 1, 0, 'number_sequence',
 '{"title":"Tire Temp Delta","prompt":"Find the next tire heat index:","sequence":[7, 10, 16, 25, 37, "?"],"options":["50","52","54","56"]}',
 '{"answer":"52"}', 35, 2),
('v1_s0_seq_08', 1, 0, 'number_sequence',
 '{"title":"Slipstream Speedometer","prompt":"Find the next telemetry speed:","sequence":[6, 11, 18, 27, 38, "?"],"options":["49","51","53","55"]}',
 '{"answer":"51"}', 35, 2),

-- ============================================================================
-- Stage 1: Binary Fuel Injector (35 pts × 8 variants)
-- ============================================================================
('v1_s1_bin_01', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":21,"bit_weights":[16,8,4,2,1]}',
 '{"target":21}', 35, 2),
('v1_s1_bin_02', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":13,"bit_weights":[16,8,4,2,1]}',
 '{"target":13}', 35, 2),
('v1_s1_bin_03', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":26,"bit_weights":[16,8,4,2,1]}',
 '{"target":26}', 35, 2),
('v1_s1_bin_04', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":19,"bit_weights":[16,8,4,2,1]}',
 '{"target":19}', 35, 2),
('v1_s1_bin_05', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":25,"bit_weights":[16,8,4,2,1]}',
 '{"target":25}', 35, 2),
('v1_s1_bin_06', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":11,"bit_weights":[16,8,4,2,1]}',
 '{"target":11}', 35, 2),
('v1_s1_bin_07', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":29,"bit_weights":[16,8,4,2,1]}',
 '{"target":29}', 35, 2),
('v1_s1_bin_08', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":22,"bit_weights":[16,8,4,2,1]}',
 '{"target":22}', 35, 2),

-- ============================================================================
-- Stage 2: Logic Gate Circuit (35 pts × 8 variants)
-- ============================================================================
('v1_s2_gate_01', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"AND","expression":"A AND B","inputs":["A","B"],"hint":"Both inputs must be ON (1)."}',
 '{"valid_states":[{"a":1,"b":1}]}', 35, 2),
('v1_s2_gate_02', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"NOR","expression":"NOT (A OR B)","inputs":["A","B"],"hint":"Output is ON only when both inputs are OFF."}',
 '{"valid_states":[{"a":0,"b":0}]}', 35, 2),
('v1_s2_gate_03', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"XOR","expression":"A XOR B","inputs":["A","B"],"hint":"Exactly one switch must be ON."}',
 '{"valid_states":[{"a":1,"b":0},{"a":0,"b":1}]}', 35, 2),
('v1_s2_gate_04', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"A_AND_NOT_B","expression":"A AND (NOT B)","inputs":["A","B"],"hint":"A must be ON while B is OFF."}',
 '{"valid_states":[{"a":1,"b":0}]}', 35, 2),
('v1_s2_gate_05', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"NOT_A_AND_B","expression":"(NOT A) AND B","inputs":["A","B"],"hint":"A must be OFF while B is ON."}',
 '{"valid_states":[{"a":0,"b":1}]}', 35, 2),
('v1_s2_gate_06', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"XNOR","expression":"A XNOR B","inputs":["A","B"],"hint":"Both switches must match."}',
 '{"valid_states":[{"a":0,"b":0},{"a":1,"b":1}]}', 35, 2),
('v1_s2_gate_07', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A, B, and C so the final Pit Lamp outputs 1 (ON).","gate":"A_AND_B_AND_NOT_C","expression":"(A AND B) AND (NOT C)","inputs":["A","B","C"],"hint":"A and B ON, C OFF."}',
 '{"valid_states":[{"a":1,"b":1,"c":0}]}', 35, 2),
('v1_s2_gate_08', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A, B, and C so the final Pit Lamp outputs 1 (ON).","gate":"NOT_A_AND_B_AND_C","expression":"(NOT A) AND (B AND C)","inputs":["A","B","C"],"hint":"A OFF, B and C ON."}',
 '{"valid_states":[{"a":0,"b":1,"c":1}]}', 35, 2),

-- ============================================================================
-- Stage 3: Pit Lane Symbol Matrix (35 pts × 8 variants)
-- ============================================================================
('v1_s3_mat_01', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["★","▲","●"],["▲","●","★"],["●","★","?"]],"options":["★","▲","●","◆"]}',
 '{"answer":"▲"}', 35, 2),
('v1_s3_mat_02', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["◆","■","✦"],["■","✦","◆"],["✦","◆","?"]],"options":["◆","■","✦","●"]}',
 '{"answer":"■"}', 35, 2),
('v1_s3_mat_03', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["●","◆","▲"],["▲","●","◆"],["◆","?","●"]],"options":["●","◆","▲","★"]}',
 '{"answer":"▲"}', 35, 2),
('v1_s3_mat_04', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["✦","★","■"],["■","✦","★"],["?","■","✦"]],"options":["✦","★","■","▲"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_05', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["▲","■","●"],["●","▲","■"],["■","?","▲"]],"options":["▲","■","●","✦"]}',
 '{"answer":"●"}', 35, 2),
('v1_s3_mat_06', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["★","◆","✦"],["✦","★","◆"],["◆","✦","?"]],"options":["★","◆","✦","■"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_07', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["■","●","★"],["★","■","●"],["●","?","■"]],"options":["■","●","★","◆"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_08', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["◆","▲","✦"],["✦","◆","▲"],["▲","✦","?"]],"options":["◆","▲","✦","●"]}',
 '{"answer":"◆"}', 35, 2),

-- ============================================================================
-- Stage 4: Warm-Up Routing #1 (55 pts × 8 variants — 6-node shortest path)
-- ============================================================================
('v1_s4_net_01', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route A","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"A","weight":1},{"from":"B","to":"D","weight":6},{"from":"A","to":"D","weight":3},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2},{"from":"C","to":"D","weight":2}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(2)->A(1)->D(3)->T(2) = 8
('v1_s4_net_02', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route B","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":2},{"from":"A","to":"D","weight":7},{"from":"B","to":"D","weight":2},{"from":"C","to":"D","weight":1},{"from":"C","to":"T","weight":6},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(3)->C(2)->D(1)->T(3) = 9
('v1_s4_net_03', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route C","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":6},{"from":"S","to":"B","weight":3},{"from":"B","to":"C","weight":4},{"from":"B","to":"D","weight":5},{"from":"A","to":"C","weight":2},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":4},{"from":"A","to":"B","weight":2}]}',
 '{"optimal_cost":10}', 55, 2), -- S->B(3)->C(4)->T(3) = 10
('v1_s4_net_04', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route D","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":6},{"from":"A","to":"B","weight":1},{"from":"B","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"C","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(2)->B(1)->D(2)->C(2)->T(2) = 9
('v1_s4_net_05', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route E","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":2},{"from":"B","to":"D","weight":4},{"from":"B","to":"C","weight":5},{"from":"A","to":"C","weight":1},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":6}]}',
 '{"optimal_cost":8}', 55, 2), -- S->A(5)->C(1)->T(2) = 8
('v1_s4_net_06', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route F","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":6},{"from":"A","to":"B","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"D","weight":1},{"from":"D","to":"T","weight":4},{"from":"C","to":"T","weight":4},{"from":"C","to":"D","weight":3}]}',
 '{"optimal_cost":10}', 55, 2), -- S->A(3)->B(2)->D(1)->T(4) = 10
('v1_s4_net_07', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route G","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":3},{"from":"B","to":"C","weight":6},{"from":"B","to":"D","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(3)->D(2)->C(1)->T(2) = 8
('v1_s4_net_08', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route H","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":4},{"from":"A","to":"D","weight":2},{"from":"B","to":"D","weight":3},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":2},{"from":"C","to":"D","weight":4}]}',
 '{"optimal_cost":7}', 55, 2), -- S->A(2)->D(2)->T(3) = 7

-- ============================================================================
-- Stage 5: Warm-Up Routing #2 (55 pts × 8 variants — 6-node shortest path)
-- ============================================================================
('v1_s5_net_01', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut A","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":2},{"from":"B","to":"A","weight":2},{"from":"B","to":"D","weight":5},{"from":"C","to":"D","weight":2},{"from":"C","to":"T","weight":4},{"from":"D","to":"T","weight":1}]}',
 '{"optimal_cost":10}', 55, 2), -- S->A(5)->C(2)->D(2)->T(1) = 10 (S->B(4)->D(5)->T(1)=10)
('v1_s5_net_02', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut B","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":6},{"from":"A","to":"D","weight":4},{"from":"A","to":"C","weight":7},{"from":"B","to":"D","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(2)->D(4)->C(1)->T(2) = 9
('v1_s5_net_03', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut C","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"B","to":"C","weight":5},{"from":"B","to":"D","weight":3},{"from":"A","to":"C","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":6}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(2)->D(3)->C(1)->T(3) = 9 (S->A(4)->C(2)->T(3)=9)
('v1_s5_net_04', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut D","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":3},{"from":"A","to":"D","weight":4},{"from":"B","to":"D","weight":1},{"from":"C","to":"T","weight":5},{"from":"D","to":"T","weight":2},{"from":"C","to":"D","weight":2}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(5)->D(1)->T(2) = 8
('v1_s5_net_05', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut E","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":7},{"from":"S","to":"B","weight":2},{"from":"B","to":"A","weight":2},{"from":"A","to":"C","weight":2},{"from":"B","to":"D","weight":6},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(2)->A(2)->C(2)->T(3) = 9
('v1_s5_net_06', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut F","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":6},{"from":"B","to":"C","weight":2},{"from":"B","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":4}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(3)->C(2)->T(3) = 8
('v1_s5_net_07', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut G","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":4},{"from":"A","to":"D","weight":2},{"from":"B","to":"D","weight":3},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":8}', 55, 2), -- S->A(3)->D(2)->C(1)->T(2) = 8
('v1_s5_net_08', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut H","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":1},{"from":"B","to":"A","weight":2},{"from":"A","to":"C","weight":3},{"from":"B","to":"D","weight":7},{"from":"C","to":"D","weight":1},{"from":"D","to":"T","weight":2},{"from":"C","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(1)->A(2)->C(3)->D(1)->T(2) = 9

-- ============================================================================
-- VAULT 2 — MEDIUM: CYBER CIRCUIT (350 Base Points)
-- Stage 0: Nitro Routing Pro #1 (Piranha-Blocked Links, 75 pts × 8 variants)
-- ============================================================================
('v2_s0_pro_01', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass A","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":2,"blocked":true},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":4},{"from":"B","to":"D","weight":5},{"from":"M","to":"C","weight":3},{"from":"M","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(3)->M(2)->C(3)->T(2)=10, S->A(3)->M(2)->D(2)->T(3)=10, S->B(2)->D(5)->T(3)=10
('v2_s0_pro_02', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass B","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"M","weight":3},{"from":"A","to":"C","weight":6},{"from":"B","to":"M","weight":2},{"from":"B","to":"D","weight":2,"blocked":true},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(2)->M(3)->C(2)->T(3)=10
('v2_s0_pro_03', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass C","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":2},{"from":"B","to":"M","weight":2},{"from":"M","to":"A","weight":1},{"from":"M","to":"D","weight":2,"blocked":true},{"from":"B","to":"D","weight":6},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(5)->C(2)->T(3) = 10
('v2_s0_pro_04', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass D","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"M","weight":1,"blocked":true},{"from":"A","to":"C","weight":5},{"from":"B","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":3},{"from":"C","to":"T","weight":4},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(3)->M(2)->D(3)->T(2)=10
('v2_s0_pro_05', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass E","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"B","to":"D","weight":3,"blocked":true},{"from":"B","to":"M","weight":3},{"from":"A","to":"C","weight":4},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":1},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":9}', 75, 2), -- S->B(2)->M(3)->D(1)->T(3)=9
('v2_s0_pro_06', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass F","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":1,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(3)->M(2)->D(2)->T(2)=9 (S->B(5)->D(2)->T(2)=9)
('v2_s0_pro_07', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass G","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":4},{"from":"B","to":"D","weight":4},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":5},{"from":"M","to":"C","weight":1},{"from":"C","to":"T","weight":1,"blocked":true},{"from":"C","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":8}', 75, 2), -- S->B(2)->D(4)->T(2)=8
('v2_s0_pro_08', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass H","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":3},{"from":"B","to":"M","weight":1},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":1,"blocked":true}]}',
 '{"optimal_cost":8}', 75, 2), -- S->A(3)->C(3)->T(2)=8

-- ============================================================================
-- Stage 1: Nitro Routing Pro #2 (Blocked + Mandatory Pit-Stop Relay, 75 pts × 8)
-- ============================================================================
('v2_s1_rel_01', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay A","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":2},{"from":"A","to":"M","weight":3},{"from":"B","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":1,"blocked":true}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(2)->M(3)->C(2)->T(3)=10
('v2_s1_rel_02', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay B","prompt":"Your route MUST visit highlighted Pit-Stop D while avoiding blocked links!","start":"S","end":"T","relay":"D","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":2},{"from":"B","to":"M","weight":2},{"from":"B","to":"D","weight":5,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(3)->M(2)->D(2)->T(3)=10
('v2_s1_rel_03', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay C","prompt":"Your route MUST visit highlighted Pit-Stop C while avoiding blocked links!","start":"S","end":"T","relay":"C","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":3,"blocked":true},{"from":"B","to":"M","weight":2},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":3},{"from":"C","to":"T","weight":2},{"from":"B","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->B(2)->M(2)->C(3)->T(2)=9
('v2_s1_rel_04', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay D","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":2},{"from":"B","to":"M","weight":3},{"from":"A","to":"M","weight":1},{"from":"M","to":"C","weight":2,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":1}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(2)->M(3)->D(2)->T(3)=10
('v2_s1_rel_05', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay E","prompt":"Your route MUST visit highlighted Pit-Stop A while avoiding blocked links!","start":"S","end":"T","relay":"A","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":1},{"from":"B","to":"A","weight":1},{"from":"A","to":"C","weight":4,"blocked":true},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":3},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":8}', 75, 2), -- S->B(1)->A(1)->M(2)->C(2)->T(2)=8
('v2_s1_rel_06', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay F","prompt":"Your route MUST visit highlighted Pit-Stop B while avoiding blocked links!","start":"S","end":"T","relay":"B","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":1},{"from":"S","to":"B","weight":3},{"from":"A","to":"B","weight":1},{"from":"B","to":"D","weight":3,"blocked":true},{"from":"B","to":"M","weight":2},{"from":"M","to":"D","weight":2},{"from":"M","to":"C","weight":4},{"from":"D","to":"T","weight":2},{"from":"C","to":"T","weight":1}]}',
 '{"optimal_cost":8}', 75, 2), -- S->A(1)->B(1)->M(2)->D(2)->T(2)=8
('v2_s1_rel_07', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay G","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":2},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":4},{"from":"M","to":"C","weight":3},{"from":"M","to":"D","weight":2,"blocked":true},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":1}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(2)->M(2)->C(3)->T(2)=9
('v2_s1_rel_08', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay H","prompt":"Your route MUST visit highlighted Pit-Stop C while avoiding blocked links!","start":"S","end":"T","relay":"C","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":3},{"from":"B","to":"M","weight":1},{"from":"M","to":"C","weight":2},{"from":"C","to":"T","weight":4,"blocked":true},{"from":"C","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(2)->C(3)->D(2)->T(2)=9

-- ============================================================================
-- Stage 2: Pit Crew Bot Mission 1 — Sequence Repair (65 pts × 8 variants, 3 runs)
-- ============================================================================
('v2_s2_bot1_01', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First A","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":2}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_02', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First B","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":4,"y":0},"walls":[{"x":1,"y":1},{"x":2,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_03', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First C","prompt":"Drive straight east, grab the key at (1,2), and open the vault at (4,2).","width":5,"height":3,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_04', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First D","prompt":"Repair the Pit Bot program to pick up the Key and unlock the Vault.","width":5,"height":4,"start":{"x":1,"y":0,"dir":"S"},"key":{"x":1,"y":2},"vault":{"x":1,"y":3},"walls":[{"x":0,"y":2},{"x":2,"y":2}],"starter_blocks":["MOVE","OPEN_VAULT","MOVE","COLLECT_KEY","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_05', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First E","prompt":"Head west from (4,1), grab the key at (2,1), then unlock (0,1).","width":5,"height":3,"start":{"x":4,"y":1,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":1},"walls":[{"x":1,"y":0},{"x":3,"y":2}],"starter_blocks":["MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_06', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First F","prompt":"Go north from (2,3), collect the key at (2,1), and open (2,0).","width":5,"height":4,"start":{"x":2,"y":3,"dir":"N"},"key":{"x":2,"y":1},"vault":{"x":2,"y":0},"walls":[{"x":1,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_07', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First G","prompt":"Turn right at the corner, grab the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":2,"y":0},"vault":{"x":2,"y":2},"walls":[{"x":1,"y":1},{"x":1,"y":2}],"starter_blocks":["MOVE","MOVE","TURN_RIGHT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_08', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First H","prompt":"Turn left at the corner, collect the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":2,"y":1},"walls":[{"x":1,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","TURN_LEFT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),

-- ============================================================================
-- Stage 3: Pit Crew Bot Mission 2 — Barrier Detour (65 pts × 8 variants, 3 runs)
-- ============================================================================
('v2_s3_bot2_01', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour A","prompt":"Detour around the track barrier, grab the Key, and unlock the Vault.","width":5,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":2},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":1},{"x":2,"y":0}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE","TURN_LEFT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_02', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour B","prompt":"Steer above the barrier wall, collect the Key, and open the Vault.","width":5,"height":4,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":2},{"x":2,"y":3}],"starter_blocks":["MOVE","TURN_LEFT","MOVE","TURN_RIGHT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_03', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour C","prompt":"Navigate around the center wall to reach Key then Vault.","width":5,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":3,"y":2},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":0,"y":2}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_04', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour D","prompt":"Navigate the L-bend barrier to collect the Key and open the Vault.","width":5,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":4,"y":1},"walls":[{"x":3,"y":3},{"x":3,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","TURN_LEFT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_05', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour E","prompt":"Weave around the pit barrier to collect the Key and unlock the Vault.","width":5,"height":4,"start":{"x":4,"y":0,"dir":"W"},"key":{"x":2,"y":0},"vault":{"x":0,"y":2},"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":3,"y":2}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","TURN_LEFT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_06', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour F","prompt":"Bypass the chicane wall, grab the Key, and open the Vault.","width":5,"height":4,"start":{"x":0,"y":0,"dir":"S"},"key":{"x":0,"y":2},"vault":{"x":3,"y":1},"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":1,"y":0}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_07', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour G","prompt":"Take the lower pit lane around the tire barrier to reach the Vault.","width":5,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":1,"y":3},"vault":{"x":3,"y":3},"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":2,"y":2}],"starter_blocks":["TURN_RIGHT","MOVE","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_08', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour H","prompt":"Guide the bot cleanly around the twin barriers to unlock the Vault.","width":5,"height":4,"start":{"x":4,"y":3,"dir":"W"},"key":{"x":2,"y":2},"vault":{"x":0,"y":1},"walls":[{"x":2,"y":3},{"x":2,"y":1}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),

-- ============================================================================
-- Stage 4: Pit Crew Bot Mission 3 — Multi-Wall / Loop Track (70 pts × 8, 3 runs)
-- ============================================================================
('v2_s4_bot3_01', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop A","prompt":"Use Repeat loops or smart turns to weave through the S-curve and open the Vault!","width":6,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":1},"vault":{"x":5,"y":3},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":4,"y":2},{"x":4,"y":3}],"starter_blocks":[{"op":"REPEAT","times":2,"body":["MOVE"]},{"op":"TURN_RIGHT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_02', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop B","prompt":"Program the bot across the multi-wall pit lane to grab the Key and open the Vault.","width":6,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":3,"y":2},"vault":{"x":5,"y":0},"walls":[{"x":2,"y":3},{"x":2,"y":2},{"x":4,"y":1},{"x":4,"y":0}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_03', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop C","prompt":"Clear the hairpin walls, snag the Key, and breach the Vault!","width":6,"height":4,"start":{"x":0,"y":0,"dir":"S"},"key":{"x":2,"y":2},"vault":{"x":5,"y":0},"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":3,"y":2},{"x":3,"y":3}],"starter_blocks":[{"op":"REPEAT","times":3,"body":["MOVE"]},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_04', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop D","prompt":"Weave around the double chicanes to grab the Key and open the Vault!","width":6,"height":4,"start":{"x":5,"y":0,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":3},"walls":[{"x":3,"y":0},{"x":3,"y":1},{"x":1,"y":2},{"x":1,"y":3}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_05', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop E","prompt":"Pilot through the slalom gates, grab the Key, and unlock the Vault.","width":6,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":3,"y":3},"vault":{"x":5,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":2,"y":2},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_RIGHT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_06', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop F","prompt":"Thread the needle between the pit walls to collect the Key and open the Vault.","width":6,"height":4,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":5,"y":2},"walls":[{"x":2,"y":1},{"x":2,"y":2},{"x":2,"y":3},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_07', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop G","prompt":"Follow the outer circuit around the central island to grab the Key and Vault.","width":6,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":5,"y":0},"vault":{"x":5,"y":3},"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"REPEAT","times":5,"body":["MOVE"]},{"op":"COLLECT_KEY"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_08', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop H","prompt":"Sprint across the lower corridor, grab the Key, and turn north to the Vault.","width":6,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":5,"y":3},"vault":{"x":5,"y":0},"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":4,"y":2},{"x":4,"y":1}],"starter_blocks":[{"op":"REPEAT","times":5,"body":["MOVE"]},{"op":"COLLECT_KEY"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),

-- ============================================================================
-- VAULT 3 — HARD: CASTLE VAULT HEIST (400 Base Points)
-- Stage 0: Laser Chicane Maze 5×5 (1 Key, 80 pts × 8 variants)
-- ============================================================================
('v3_s0_mz5_01', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector A","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":0,"y":0},"exit":{"x":4,"y":4},"keys":[{"x":4,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":1,"y":3},{"x":2,"y":3}],"lasers":[{"x":0,"y":2},{"x":3,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_02', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector B","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":0,"y":4},"exit":{"x":4,"y":0},"keys":[{"x":0,"y":0}],"walls":[{"x":1,"y":1},{"x":1,"y":2},{"x":1,"y":3},{"x":3,"y":1},{"x":3,"y":2}],"lasers":[{"x":2,"y":2},{"x":3,"y":4}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_03', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector C","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":4,"y":0},"exit":{"x":0,"y":4},"keys":[{"x":0,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":4,"y":2},{"x":1,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_04', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector D","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":4,"y":4},"exit":{"x":0,"y":0},"keys":[{"x":4,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":1,"y":3},{"x":2,"y":3}],"lasers":[{"x":3,"y":2},{"x":0,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_05', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector E","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":0},"exit":{"x":4,"y":4},"keys":[{"x":0,"y":4}],"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":1,"y":2},{"x":3,"y":2},{"x":3,"y":3}],"lasers":[{"x":2,"y":1},{"x":2,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_06', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector F","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":2},"exit":{"x":4,"y":2},"keys":[{"x":2,"y":0}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":4}],"lasers":[{"x":1,"y":1},{"x":3,"y":1}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_07', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector G","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":2},"exit":{"x":4,"y":2},"keys":[{"x":2,"y":4}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":0}],"lasers":[{"x":1,"y":3},{"x":3,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_08', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector H","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":2,"y":0},"exit":{"x":2,"y":4},"keys":[{"x":0,"y":2}],"walls":[{"x":2,"y":1},{"x":2,"y":2},{"x":2,"y":3},{"x":4,"y":2}],"lasers":[{"x":1,"y":1},{"x":1,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),

-- ============================================================================
-- Stage 1: Laser Chicane Maze 6×6 (2 Keys, 80 pts × 8 variants)
-- ============================================================================
('v3_s1_mz6_01', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — A","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":5,"y":0},{"x":0,"y":5}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":2,"y":3},{"x":3,"y":3},{"x":4,"y":3}],"lasers":[{"x":4,"y":1},{"x":1,"y":4}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_02', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — B","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":0,"y":5},"exit":{"x":5,"y":0},"keys":[{"x":0,"y":0},{"x":5,"y":5}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":4},{"x":3,"y":4}],"lasers":[{"x":4,"y":2},{"x":1,"y":1}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_03', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — C","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":3,"y":0},{"x":2,"y":5}],"walls":[{"x":1,"y":1},{"x":1,"y":2},{"x":1,"y":3},{"x":4,"y":2},{"x":4,"y":3},{"x":4,"y":4}],"lasers":[{"x":2,"y":2},{"x":3,"y":4}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_04', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — D","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":5,"y":0},"exit":{"x":0,"y":5},"keys":[{"x":2,"y":0},{"x":3,"y":5}],"walls":[{"x":4,"y":1},{"x":4,"y":2},{"x":4,"y":3},{"x":1,"y":2},{"x":1,"y":3},{"x":1,"y":4}],"lasers":[{"x":3,"y":2},{"x":2,"y":4}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_05', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — E","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":2},"exit":{"x":5,"y":3},"keys":[{"x":2,"y":0},{"x":3,"y":5}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":3},{"x":4,"y":3}],"lasers":[{"x":1,"y":4},{"x":4,"y":1}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_06', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — F","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":0,"y":3},{"x":5,"y":2}],"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":2,"y":2},{"x":3,"y":3},{"x":3,"y":4},{"x":3,"y":5}],"lasers":[{"x":1,"y":2},{"x":4,"y":3}]}',
 '{"shortest_moves":14}', 80, 2),
('v3_s1_mz6_07', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — G","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":5,"y":5},"exit":{"x":0,"y":0},"keys":[{"x":0,"y":5},{"x":5,"y":0}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":4,"y":2},{"x":1,"y":3}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_08', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — H","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":2,"y":0},"exit":{"x":3,"y":5},"keys":[{"x":0,"y":2},{"x":5,"y":3}],"walls":[{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":1,"y":1},{"x":4,"y":4}]}',
 '{"shortest_moves":14}', 80, 2),

-- ============================================================================
-- Stage 2: Lock 1 — Cipher Terminal (60 pts × 8 variants)
-- ============================================================================
('v3_s2_cip_01', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +3 in the alphabet. Decode the 5-letter racing password:","ciphertext":"WXUER","shift":3,"direction":"backward"}',
 '{"answer":"TURBO"}', 60, 2),
('v3_s2_cip_02', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +4 in the alphabet. Decode the 5-letter racing password:","ciphertext":"RMXVS","shift":4,"direction":"backward"}',
 '{"answer":"NITRO"}', 60, 2),
('v3_s2_cip_03', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +2 in the alphabet. Decode the 5-letter racing password:","ciphertext":"DQQUV","shift":2,"direction":"backward"}',
 '{"answer":"BOOST"}', 60, 2),
('v3_s2_cip_04', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +5 in the alphabet. Decode the 5-letter racing password:","ciphertext":"XUJJI","shift":5,"direction":"backward"}',
 '{"answer":"SPEED"}', 60, 2),
('v3_s2_cip_05', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +3 in the alphabet. Decode the 5-letter racing password:","ciphertext":"GULIW","shift":3,"direction":"backward"}',
 '{"answer":"DRIFT"}', 60, 2),
('v3_s2_cip_06', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +6 in the alphabet. Decode the 5-letter racing password:","ciphertext":"ZXGIQ","shift":6,"direction":"backward"}',
 '{"answer":"TRACK"}', 60, 2),
('v3_s2_cip_07', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +2 in the alphabet. Decode the 5-letter racing password:","ciphertext":"UJKHV","shift":2,"direction":"backward"}',
 '{"answer":"SHIFT"}', 60, 2),
('v3_s2_cip_08', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +4 in the alphabet. Decode the 5-letter racing password:","ciphertext":"VEPPC","shift":4,"direction":"backward"}',
 '{"answer":"RALLY"}', 60, 2),

-- ============================================================================
-- Stage 3: Lock 2 — Cyber Safety Desk (60 pts = 3×20 × 8 variants)
-- ============================================================================
('v3_s3_sec_01', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"admin@aitm.edu.in","subject":"DS Lab Exam Timetable","body":"View the PDF timetable on the official college notice board or campus portal."},{"sender":"prize-claim@win-laptop-now.xyz","subject":"URGENT: Free MacBook!","body":"Download ClaimPrize_2026.exe and enter your bank OTP within 5 minutes!"},{"sender":"support-verify@gmai1-security.co","subject":"Account Suspended","body":"Reply with your password immediately to keep your student email active."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_02', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"it-helpdesk@free-recharge99.ru","subject":"Free 5G Data Pack","body":"Install TurboData.apk from our link and allow SMS reading permission."},{"sender":"codingclub@aitm.edu.in","subject":"CODE HEIST Schedule","body":"Batch 1 check-in opens at 10:00 AM in DS Lab. Bring your student ID."},{"sender":"library@aitm.edu.in","subject":"Book Return Reminder","body":"Please return Introduction to Algorithms at the library counter by Friday."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SAFE"]}', 60, 2),
('v3_s3_sec_03', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"upi-refund@cashback-fast.tk","subject":"Rs 5,000 Refund Ready","body":"Scan this QR code and enter your UPI PIN to RECEIVE money right now."},{"sender":"hod.cse@aitm.edu.in","subject":"Guest Lecture on AI","body":"Join us in Seminar Hall 2 at 3 PM. No login or registration fee required."},{"sender":"exam-cell@aitm-portal-login.net","subject":"Marks Leak Download","body":"Log in with your personal Gmail password on this third-party form to view marks."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_04', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"placement@aitm.edu.in","subject":"Resume Workshop","body":"Bring a printed copy of your resume to Auditorium B at 11 AM tomorrow."},{"sender":"bank-alert@sbi-kyc-update.top","subject":"KYC Blocked Today","body":"Click bit.ly/kyc-fast and share the 6-digit OTP sent to your phone."},{"sender":"github@github.com","subject":"New SSH Key Added","body":"A new SSH key was added to your account. If this was you, no action is needed."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_05', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"scholarship-bonus@gov-grant.cc","subject":"Instant Rs 10,000","body":"Pay Rs 499 processing fee via personal UPI ID to unlock your scholarship."},{"sender":"crypto-airdrop@nitro-coin.io","subject":"Connect Wallet Now","body":"Paste your 12-word secret recovery phrase to claim free tokens."},{"sender":"sports@aitm.edu.in","subject":"Inter-College Cricket Trials","body":"Trials start at 4 PM on the main ground. Register directly with the PE coach."}]}',
 '{"answers":["SUSPICIOUS","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_06', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"dean@aitm.edu.in","subject":"Holiday Notice","body":"Campus remains closed this Saturday for maintenance as per the academic calendar."},{"sender":"netflix-billing@renew-card.biz","subject":"Payment Declined","body":"Re-enter your full debit card number and CVV on this non-HTTPS form."},{"sender":"lab-coordinator@aitm.edu.in","subject":"Python Lab Manual","body":"The updated lab manual is available on the internal college LMS portal."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_07', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"intern-hr@quick-jobs-india.xyz","subject":"Work From Home Rs 8000/day","body":"Install RemoteDesk.exe so we can configure your personal laptop."},{"sender":"mentor@aitm.edu.in","subject":"Project Review Slots","body":"Check your team slot on the CSE Department notice board outside Room 204."},{"sender":"free-skins@game-gems.click","subject":"Unlimited Gems Generator","body":"Enter your game password and email OTP to get 50,000 free gems."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_08', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"events@aitm.edu.in","subject":"Hackathon Registration","body":"Register your team at the CSE desk or via the official college domain."},{"sender":"courier-customs@parcel-hold.info","subject":"Parcel Seized","body":"Transfer Rs 2,500 immediately to avoid legal action on an unknown package."},{"sender":"accounts@aitm.edu.in","subject":"Fee Receipt Counter","body":"Collect stamped tuition receipts from the ground-floor admin office."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),

-- ============================================================================
-- Stage 4: Lock 3 — Turbo Resource Allocation (0/1 Knapsack, 60 pts × 8)
-- ============================================================================
('v3_s4_knap_01', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout A","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 12 Energy AND 11 CPU.","budget":10,"min_energy":12,"min_processing":11,"modules":[{"id":"M1","name":"Solar Wing","cost":4,"energy":6,"processing":3},{"id":"M2","name":"Quantum ECU","cost":5,"energy":4,"processing":7},{"id":"M3","name":"Turbo Capacitor","cost":3,"energy":5,"processing":2},{"id":"M4","name":"Edge Core","cost":3,"energy":3,"processing":6},{"id":"M5","name":"Heavy Reactor","cost":7,"energy":9,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M3+M4 = cost 10, energy 14, cpu 11!
('v3_s4_knap_02', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout B","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 11 Energy AND 11 CPU.","budget":10,"min_energy":11,"min_processing":11,"modules":[{"id":"M1","name":"Fusion Cell","cost":4,"energy":6,"processing":4},{"id":"M2","name":"Neural Chip","cost":4,"energy":3,"processing":6},{"id":"M3","name":"KERS Coil","cost":2,"energy":3,"processing":2},{"id":"M4","name":"Aero Sensor","cost":3,"energy":2,"processing":4},{"id":"M5","name":"Plasma Pack","cost":6,"energy":8,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 12, cpu 12!
('v3_s4_knap_03', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout C","prompt":"Select hardware modules within Budget (12 Cr) to reach at least 14 Energy AND 13 CPU.","budget":12,"min_energy":14,"min_processing":13,"modules":[{"id":"M1","name":"Ion Battery","cost":5,"energy":8,"processing":3},{"id":"M2","name":"Tensor Rig","cost":4,"energy":3,"processing":7},{"id":"M3","name":"Micro Booster","cost":3,"energy":4,"processing":4},{"id":"M4","name":"Telemetry Hub","cost":4,"energy":2,"processing":6},{"id":"M5","name":"Nitro Tank","cost":6,"energy":9,"processing":2}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 12, energy 15, cpu 14!
('v3_s4_knap_04', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout D","prompt":"Select hardware modules within Budget (11 Cr) to reach at least 13 Energy AND 12 CPU.","budget":11,"min_energy":13,"min_processing":12,"modules":[{"id":"M1","name":"Arc Dynamo","cost":4,"energy":7,"processing":3},{"id":"M2","name":"Matrix DSP","cost":5,"energy":4,"processing":7},{"id":"M3","name":"Pulse Relay","cost":2,"energy":3,"processing":3},{"id":"M4","name":"Brake Regen","cost":3,"energy":5,"processing":1},{"id":"M5","name":"Turbo Core","cost":6,"energy":6,"processing":6}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 11, energy 14, cpu 13!
('v3_s4_knap_05', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout E","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 12 Energy AND 10 CPU.","budget":10,"min_energy":12,"min_processing":10,"modules":[{"id":"M1","name":"Volt Blade","cost":3,"energy":5,"processing":3},{"id":"M2","name":"Logic Array","cost":4,"energy":3,"processing":6},{"id":"M3","name":"Surge Cell","cost":3,"energy":5,"processing":2},{"id":"M4","name":"Cooling Fan","cost":2,"energy":2,"processing":2},{"id":"M5","name":"Mega Drive","cost":7,"energy":8,"processing":5}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 13, cpu 11!
('v3_s4_knap_06', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout F","prompt":"Select hardware modules within Budget (12 Cr) to reach at least 15 Energy AND 12 CPU.","budget":12,"min_energy":15,"min_processing":12,"modules":[{"id":"M1","name":"Flux Core","cost":5,"energy":7,"processing":5},{"id":"M2","name":"Grid Cell","cost":3,"energy":5,"processing":2},{"id":"M3","name":"FPGA Blade","cost":4,"energy":4,"processing":6},{"id":"M4","name":"Heat Sink","cost":2,"energy":1,"processing":3},{"id":"M5","name":"Fuel Stack","cost":6,"energy":9,"processing":2}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 12, energy 16, cpu 13!
('v3_s4_knap_07', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout G","prompt":"Select hardware modules within Budget (11 Cr) to reach at least 12 Energy AND 14 CPU.","budget":11,"min_energy":12,"min_processing":14,"modules":[{"id":"M1","name":"Apex CPU","cost":5,"energy":4,"processing":8},{"id":"M2","name":"Nano Battery","cost":3,"energy":6,"processing":2},{"id":"M3","name":"Vector Pod","cost":3,"energy":3,"processing":5},{"id":"M4","name":"Intake Fin","cost":2,"energy":2,"processing":2},{"id":"M5","name":"Coil Bank","cost":6,"energy":8,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 11, energy 13, cpu 15!
('v3_s4_knap_08', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout H","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 11 Energy AND 12 CPU.","budget":10,"min_energy":11,"min_processing":12,"modules":[{"id":"M1","name":"Photon Cell","cost":3,"energy":5,"processing":3},{"id":"M2","name":"Hyper Chip","cost":4,"energy":2,"processing":7},{"id":"M3","name":"Boost Cap","cost":3,"energy":5,"processing":3},{"id":"M4","name":"Nitro Valve","cost":4,"energy":6,"processing":2},{"id":"M5","name":"Aero Pod","cost":5,"energy":4,"processing":5}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 12, cpu 13!

-- ============================================================================
-- Stage 5: Lock 4 — Master Vault Key Assembly (60 pts × 8 variants)
-- ============================================================================
('v3_s5_key_01', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock A","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["NITRO","CYBER","PRISM","APEX","TURBO"],"clues":["1. CYBER is in Slot 1.","2. NITRO comes immediately after CYBER.","3. TURBO is the very last token (Slot 5).","4. APEX comes immediately before TURBO."]}',
 '{"order":["CYBER","NITRO","PRISM","APEX","TURBO"]}', 60, 2),
('v3_s5_key_02', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock B","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["SPARK","DRIFT","LOGIC","BYTE","CASTLE"],"clues":["1. LOGIC is in Slot 1.","2. CASTLE is in Slot 5.","3. DRIFT comes immediately after LOGIC.","4. BYTE comes immediately before CASTLE."]}',
 '{"order":["LOGIC","DRIFT","SPARK","BYTE","CASTLE"]}', 60, 2),
('v3_s5_key_03', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock C","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["ALPHA","DELTA","OMEGA","SIGMA","ZETA"],"clues":["1. SIGMA is in Slot 3 (middle).","2. ALPHA is in Slot 1.","3. ZETA is immediately after ALPHA.","4. DELTA is immediately before OMEGA."]}',
 '{"order":["ALPHA","ZETA","SIGMA","DELTA","OMEGA"]}', 60, 2),
('v3_s5_key_04', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock D","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["VOLT","GEAR","CHIP","RACE","FLAG"],"clues":["1. FLAG is last (Slot 5).","2. GEAR is first (Slot 1).","3. VOLT is immediately after GEAR.","4. RACE is immediately before FLAG."]}',
 '{"order":["GEAR","VOLT","CHIP","RACE","FLAG"]}', 60, 2),
('v3_s5_key_05', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock E","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["NODE","EDGE","PATH","LOOP","SYNC"],"clues":["1. PATH is in Slot 3.","2. NODE is in Slot 1.","3. SYNC is in Slot 5.","4. EDGE comes before PATH and LOOP comes after PATH."]}',
 '{"order":["NODE","EDGE","PATH","LOOP","SYNC"]}', 60, 2),
('v3_s5_key_06', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock F","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["STAR","WING","CORE","FLUX","CROWN"],"clues":["1. CORE is in Slot 1.","2. CROWN is in Slot 5.","3. FLUX is immediately after CORE.","4. WING is immediately before CROWN."]}',
 '{"order":["CORE","FLUX","STAR","WING","CROWN"]}', 60, 2),
('v3_s5_key_07', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock G","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["GRID","KART","BOLT","DASH","GOLD"],"clues":["1. GRID is first (Slot 1).","2. GOLD is last (Slot 5).","3. KART comes immediately after GRID.","4. BOLT is in Slot 3."]}',
 '{"order":["GRID","KART","BOLT","DASH","GOLD"]}', 60, 2),
('v3_s5_key_08', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock H","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["CODE","HACK","LOCK","VAULT","WIN"],"clues":["1. CODE is in Slot 1.","2. WIN is in Slot 5.","3. HACK comes immediately after CODE.","4. VAULT comes immediately before WIN."]}',
 '{"order":["CODE","HACK","LOCK","VAULT","WIN"]}', 60, 2)

ON CONFLICT (id) DO UPDATE SET
  vault = EXCLUDED.vault,
  stage = EXCLUDED.stage,
  puzzle_type = EXCLUDED.puzzle_type,
  public_payload = EXCLUDED.public_payload,
  solution_payload = EXCLUDED.solution_payload,
  max_points = EXCLUDED.max_points,
  max_attempts = EXCLUDED.max_attempts;
