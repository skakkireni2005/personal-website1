/*
 * Graph content. Every node is a piece of the site; every edge is a real relationship.
 *
 * Node fields:
 *   id     unique slug, also used in the URL (#id)
 *   label  short name drawn on the graph
 *   group  "root" | "professional" | "personal" | "skill"
 *   kind   small label shown above the title in the side panel
 *   meta   one line under the title (role, dates, place)
 *   body   array of paragraphs for the side panel
 *
 * Edges: [sourceId, targetId]. Undirected. An edge between a personal node and a
 * professional node is a "bridge" and is the point of having one big graph.
 *
 * v1 skeleton: professional content is condensed from the resume; personal nodes
 * are placeholders.
 */
window.GRAPH = {
  nodes: [
    // ---- root & hubs ----
    { id: "me", label: "Saisujith Kakkireni", group: "root", kind: "Hello",
      meta: "Electrical & Computer Engineering · Cornell",
      body: ["Hardware engineer working across RTL, computer architecture and power systems.",
             "This site is a graph. Professional work is on one side, personal life on the other, and the edges between them are the interesting part. Drag, zoom and click anything."] },
    { id: "professional", label: "Professional", group: "professional", kind: "Hub",
      meta: "Work, research, projects, skills",
      body: ["Everything I've built or worked on."] },
    { id: "personal", label: "Personal", group: "personal", kind: "Hub",
      meta: "Interests, places, side curiosities",
      body: ["The non-résumé half. More coming soon."] },

    // ---- education ----
    { id: "cornell", label: "Cornell University", group: "professional", kind: "Education",
      meta: "B.S. ECE (May 2027) · M.Eng. ECE (Dec 2027)",
      body: ["Coursework in computer architecture, digital logic, embedded systems, machine learning and data center networks."] },

    // ---- experience ----
    { id: "nvidia", label: "NVIDIA", group: "professional", kind: "Experience · Incoming",
      meta: "AI GPU Power Architecture Intern · Summer 2027",
      body: ["Write-up coming soon."] },
    { id: "amazon", label: "Amazon", group: "professional", kind: "Experience",
      meta: "Software Engineer Intern · Sep – Dec 2026",
      body: ["Write-up coming soon."] },
    { id: "spacex", label: "SpaceX", group: "professional", kind: "Experience",
      meta: "Starlink Hardware Development Engineer Intern · Jun – Aug 2026",
      body: ["Starlink Aviation: electrical schematics for Starlink WiFi on 800+ Boeing 737s, flight-hardware leak and moisture test methods, RF desense fixes on the A380, and an AI agent that auto-generates drawing change logs."] },
    { id: "csl", label: "Computer Systems Lab", group: "professional", kind: "Research",
      meta: "Undergraduate Researcher · Cornell · Mar – May 2026",
      body: ["Heterogeneous GPU/CPU systems and HBM for a processing-in-memory project, data delivery for LLM inference in large datacenters, and sparse attention acceleration with compute-enabled memory."] },
    { id: "ga", label: "General Atomics", group: "professional", kind: "Experience",
      meta: "Electrical Engineering Intern · Jun – Aug 2025",
      body: ["Simscape model of an aircraft's three-phase AC power system, a scaled lightning generator reproducing DO-160G Waveform 4A transients, and bonding verification across four aircraft."] },

    // ---- projects ----
    { id: "matmul", label: "Optimized Matrix Multiply", group: "professional", kind: "Project",
      meta: "C · VTune · Feb 2026",
      body: ["10× faster 2000×2000 matrix multiply through loop reordering, tiling, register blocking and prefetching. Pipeline stalls went from 50% to 5.3%."] },
    { id: "riscv-mc", label: "RISC-V Multi-Core", group: "professional", kind: "Project",
      meta: "SystemVerilog · Dec 2025",
      body: ["A four-core RISC-V system with private I-caches, banked shared D-caches and a ring network. Multi-threaded mergesort ran 1.7× faster."] },
    { id: "riscv-accel", label: "RISC-V vs. Accelerator", group: "professional", kind: "Project",
      meta: "SystemVerilog · FPGA · Dec 2024",
      body: ["A single-cycle RISC-V processor on a DE0 FPGA, compared against an FSM-controlled accumulation accelerator: 10× speedup and 20× less area."] },

    // ---- skills (shared vocabulary that ties things together) ----
    { id: "sv", label: "SystemVerilog / RTL", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "fpga", label: "FPGA", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "arch", label: "Computer Architecture", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "memory", label: "Caches & Memory", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "ai-hw", label: "AI Hardware", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "c", label: "C / C++", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "python", label: "Python", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "power", label: "Power Systems", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "rf", label: "RF", group: "skill", kind: "Skill", meta: "", body: [] },
    { id: "avionics", label: "Aircraft Hardware", group: "skill", kind: "Skill", meta: "", body: [] },

    // ---- personal (placeholders) ----
    { id: "aviation", label: "Aviation", group: "personal", kind: "Interest", meta: "", body: ["Coming soon."] },
    { id: "languages", label: "Programming Languages", group: "personal", kind: "Interest",
      meta: "", body: ["Coming soon."] },
    { id: "oc", label: "Orange County", group: "personal", kind: "Place", meta: "Home", body: ["Coming soon."] },
    { id: "ithaca", label: "Ithaca", group: "personal", kind: "Place", meta: "", body: ["Coming soon."] },
  ],

  edges: [
    ["me", "professional"], ["me", "personal"],

    ["professional", "cornell"], ["professional", "nvidia"], ["professional", "amazon"],
    ["professional", "spacex"], ["professional", "csl"], ["professional", "ga"],
    ["professional", "matmul"], ["professional", "riscv-mc"], ["professional", "riscv-accel"],

    ["cornell", "csl"], ["cornell", "matmul"], ["cornell", "riscv-mc"], ["cornell", "riscv-accel"],

    ["nvidia", "ai-hw"], ["nvidia", "power"], ["nvidia", "arch"],
    ["amazon", "python"],
    ["spacex", "rf"], ["spacex", "avionics"], ["spacex", "python"],
    ["csl", "ai-hw"], ["csl", "memory"], ["csl", "arch"],
    ["ga", "power"], ["ga", "avionics"],
    ["matmul", "c"], ["matmul", "memory"], ["matmul", "arch"],
    ["riscv-mc", "sv"], ["riscv-mc", "arch"], ["riscv-mc", "memory"], ["riscv-mc", "python"],
    ["riscv-accel", "sv"], ["riscv-accel", "fpga"], ["riscv-accel", "arch"],

    ["personal", "aviation"], ["personal", "languages"], ["personal", "oc"], ["personal", "ithaca"],

    // bridges between the two halves
    ["aviation", "spacex"], ["aviation", "ga"], ["aviation", "avionics"],
    ["languages", "arch"], ["languages", "c"],
    ["ithaca", "cornell"],
  ],
};
