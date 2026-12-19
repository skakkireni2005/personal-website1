/*
 * Site content. The graph: you in the center -> Professional / Personal -> categories -> entries.
 * Layout is automatic (radial) and never overlaps or crosses lines.
 *
 * Node fields:
 *   id      unique slug, also used in the URL (#id)
 *   parent  id of the node it hangs off (omit only for the root)
 *   label   short name drawn on the graph
 *   meta    one line under the title in the panel (role, degree, tools)
 *   when    dates, shown under meta
 *   body    array of paragraphs for the panel
 *   skills  ids from the skills list below; listed in the panel, and clicking one highlights
 *           every entry that uses it
 *   also    ids of related nodes, listed in the panel as "See also"
 *   short   one-line description, used on the summary page (projects)
 *
 * Order in this file is the order around the graph (top to bottom on each side).
 */
window.GRAPH = {
  nodes: [
    { id: "me", label: "Saisujith Kakkireni",
      meta: "Electrical and Computer Engineering, Cornell",
      body: ["Hardware engineer working across RTL, computer architecture and power systems.",
             "Everything here is one graph: work on one side, life on the other. Click any circle to read more."] },

    // ---------------------------------------------------------------- professional
    { id: "professional", parent: "me", label: "Professional",
      meta: "Roles, research, projects and education",
      body: ["Everything I've built or worked on, newest first."] },

    { id: "experience", parent: "professional", label: "Experience" },
    { id: "ga", parent: "experience", label: "General Atomics",
      meta: "Electrical Engineering Intern", when: "Jun – Aug 2025",
      url: "https://www.ga-asi.com/remotely-piloted-aircraft/mq-9b-skyguardian",
      body: ["Simscape model of an aircraft's three-phase AC power system, a scaled lightning generator reproducing DO-160G Waveform 4A transients, and bonding verification across four aircraft."],
      skills: ["power", "avionics"] },
    { id: "spacex", parent: "experience", label: "SpaceX",
      meta: "Starlink Hardware Development Engineer Intern", when: "Jun – Aug 2026",
      url: "https://starlink.com/business/aviation",
      body: ["Starlink Aviation: electrical schematics for Starlink WiFi on 800+ Boeing 737s, flight-hardware leak and moisture test methods, RF desense fixes on the A380, and an AI agent that auto-generates drawing change logs."],
      skills: ["rf", "avionics", "python"] },
    { id: "amazon", parent: "experience", label: "Amazon",
      meta: "Software Engineer Intern", when: "Sep – Dec 2026",
      url: "https://atoz.amazon/en-us/jobs/teams/finance-and-global-business-services/finance/worldwide-amazon-stores",
      body: ["Write-up coming soon."],
      skills: ["python"] },
    { id: "nvidia", parent: "experience", label: "NVIDIA",
      meta: "AI GPU Power Architecture Intern", when: "Incoming, summer 2027",
      url: "https://www.nvidia.com/en-us/data-center/technologies/rubin/",
      body: ["Write-up coming soon."],
      skills: ["ai-hw", "power", "arch"] },

    // Not on the graph for now. To bring it back, uncomment and add a "Research" category:
    // { id: "research", parent: "professional", label: "Research" },
    // { id: "csl", parent: "research", label: "Computer Systems Lab",
    //   meta: "Undergraduate Researcher, Cornell", when: "Mar – May 2026",
    //   body: ["Heterogeneous GPU/CPU systems and HBM for a processing-in-memory project, data delivery for LLM inference in large datacenters, and sparse attention acceleration with compute-enabled memory."],
    //   skills: ["ai-hw", "memory", "arch"] },

    { id: "projects", parent: "professional", label: "Projects" },
    { id: "riscv-accel", parent: "projects", label: "Single-Core CPU vs. Accelerator",
      meta: "SystemVerilog, FPGA", when: "Dec 2024",
      body: ["A single-cycle RISC-V processor on a DE0 FPGA, compared against an FSM-controlled accumulation accelerator: 10× speedup and 20× less area."],
      skills: ["sv", "fpga", "arch"] },
    { id: "riscv-mc", parent: "projects", label: "Multi-Core System",
      short: "Four-core RISC-V system with shared caches and a ring network. Mergesort ran 1.7× faster.",
      meta: "SystemVerilog", when: "Dec 2025",
      body: ["A four-core RISC-V system with private I-caches, banked shared D-caches and a ring network. Multi-threaded mergesort ran 1.7× faster."],
      skills: ["sv", "arch", "memory", "python"] },
    { id: "matmul", parent: "projects", label: "Optimized Matrix Multiply",
      short: "10× faster 2000×2000 matrix multiply through tiling, register blocking and prefetching.",
      meta: "C, VTune", when: "Feb 2026",
      body: ["10× faster 2000×2000 matrix multiply through loop reordering, tiling, register blocking and prefetching. Pipeline stalls went from 50% to 5.3%."],
      skills: ["c", "memory", "arch"] },

    { id: "education", parent: "professional", label: "Education" },
    { id: "oxford", parent: "education", label: "Oxford Academy",
      meta: "High school diploma",
      body: ["Coming soon."] },
    { id: "cornell-bs", parent: "education", label: "Cornell B.S. ECE",
      meta: "Cornell University, B.S. Electrical and Computer Engineering", when: "May 2027",
      body: ["Coursework in computer architecture, digital logic, embedded systems, machine learning and data center networks."],
      also: ["ithaca"] },
    { id: "cornell-meng", parent: "education", label: "Cornell M.Eng. ECE",
      meta: "Cornell University, M.Eng. Electrical and Computer Engineering", when: "Dec 2027",
      body: ["Coming soon."],
      also: ["ithaca"] },

    // ---------------------------------------------------------------- personal
    { id: "personal", parent: "me", label: "Personal",
      meta: "Interests and places",
      body: ["The non-résumé half. More coming soon."] },

    { id: "interests", parent: "personal", label: "Interests" },
    { id: "aviation", parent: "interests", label: "Aviation",
      body: ["Coming soon."],
      skills: ["avionics"], also: ["spacex", "ga"] },
    { id: "languages", parent: "interests", label: "Programming Languages",
      body: ["Coming soon."],
      skills: ["arch", "c"] },

    { id: "places", parent: "personal", label: "Places" },
    { id: "oc", parent: "places", label: "Orange County", meta: "Home",
      body: ["Coming soon."] },
    { id: "ithaca", parent: "places", label: "Ithaca", meta: "Where Cornell is",
      body: ["Coming soon."], also: ["cornell-bs", "cornell-meng"] },
  ],

  // Not drawn as circles: they appear in panels, and opening one highlights where it's used.
  skills: [
    { id: "sv", label: "SystemVerilog / RTL" },
    { id: "fpga", label: "FPGA" },
    { id: "arch", label: "Computer Architecture" },
    { id: "memory", label: "Caches & Memory" },
    { id: "ai-hw", label: "AI Hardware" },
    { id: "c", label: "C / C++" },
    { id: "python", label: "Python" },
    { id: "power", label: "Power Systems" },
    { id: "rf", label: "RF" },
    { id: "avionics", label: "Aircraft Hardware" },
  ],
};

// Shown as icons on the summary page and in the corner of the graph.
// resume.pdf in the repo root is the public copy, without the phone number.
window.GRAPH.links = {
  linkedin: "https://www.linkedin.com/in/saisujith-kakkireni-791b752b1/",
  github: "https://github.com/skakkireni2005",
  resume: "resume.pdf",
};
