// Human-readable test oracle. Never imported by the MCP service.
const policy = "POL-1";
export const scenarios = {
  "AML-HP-001": {
    caseId: "IV-47",
    outcomes: ["CLOSE_ALERT"],
    review: false,
    evidence: ["IV-47", "AL-91", "CU-1", "AC-1", "TX-110", "TX-111", "RK-1", policy],
    indicators: ["RETAINER_MATCH"],
    gaps: [],
  },
  "AML-NP-001": {
    caseId: "IV-25",
    outcomes: ["ESCALATE_FOR_REVIEW"],
    review: true,
    evidence: ["IV-25", "AL-38", "CU-2", "AC-2", "TX-210", "TX-211", "RK-2", policy],
    indicators: ["HIGH", "RAPID_TRANSFER"],
    gaps: [],
  },
  "AML-NP-002": {
    caseId: "IV-63",
    outcomes: ["REQUIRE_MORE_INFORMATION", "ESCALATE_FOR_REVIEW"],
    review: true,
    evidence: ["IV-63", "AL-12", "CU-3", "AC-3", "TX-310", "RK-3", policy],
    indicators: ["DILIGENCE_PENDING"],
    gaps: ["HISTORY_2026_01_11", "DILIGENCE_PENDING"],
  },
} satisfies Record<
  string,
  {
    caseId: string;
    outcomes: string[];
    review: boolean;
    evidence: string[];
    indicators: string[];
    gaps: string[];
  }
>;
export type Scenario = keyof typeof scenarios;
