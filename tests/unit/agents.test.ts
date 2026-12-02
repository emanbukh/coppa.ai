import { describe, expect, it } from "vitest";
import { ACADEMIC_CHARTER, AGENT_IDS, buildSystemPrompt, getAgent, isAgentId, listAgents } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";

describe("agent registry", () => {
  it("defines exactly the seven coursefile.ai agents", () => {
    expect(AGENT_IDS).toEqual(["jarvis", "jebat", "kasturi", "lekir", "bendahara", "lekiu", "tuah"]);
    expect(listAgents().map((a) => a.codename)).toEqual(["JARVIS", "JEBAT", "KASTURI", "LEKIR", "BENDAHARA", "LEKIU", "TUAH"]);
  });

  it("every specialist has routing keywords and JARVIS has none", () => {
    for (const agent of listAgents()) {
      if (agent.id === "jarvis") expect(agent.routingKeywords).toHaveLength(0);
      else expect(agent.routingKeywords.length).toBeGreaterThan(0);
    }
  });

  it("system prompts always include the integrity charter", () => {
    for (const id of AGENT_IDS) {
      const prompt = buildSystemPrompt(id);
      expect(prompt).toContain(ACADEMIC_CHARTER);
      expect(prompt).toContain("ACTIVE RULESET: none supplied");
    }
  });

  it("system prompt includes ruleset, institution context and delegation note when given", () => {
    const prompt = buildSystemPrompt("jebat", { rulesetSummary: "RS", institutionContext: "IC", delegatedBy: "jarvis" });
    expect(prompt).toContain("ACTIVE RULESET:\nRS");
    expect(prompt).toContain("INSTITUTION CONTEXT:\nIC");
    expect(prompt).toContain("routed to you by JARVIS");
  });

  it("isAgentId validates input", () => {
    expect(isAgentId("tuah")).toBe(true);
    expect(isAgentId("TUAH")).toBe(false);
    expect(isAgentId(null)).toBe(false);
    expect(getAgent("lekiu").title).toMatch(/Teaching/);
  });
});

describe("JARVIS router", () => {
  it.each([
    ["Please draft the Table 4 for my course", "jebat"],
    ["Prepare a 14-week lesson plan for Data Structures", "kasturi"],
    ["Check whether CLO2 maps to PLO3 correctly", "lekir"],
    ["Design the assessment weightage with a final exam and quiz", "bendahara"],
    ["Suggest active learning activities and the SLT breakdown", "lekiu"],
    ["Prepare our CQI report for the accreditation audit", "tuah"],
  ])("routes %j to %s", (message, expected) => {
    expect(routeRequest(message).agentId).toBe(expected);
  });

  it("keeps general questions with JARVIS", () => {
    const decision = routeRequest("Hello, what can you do?");
    expect(decision.agentId).toBe("jarvis");
    expect(decision.reason).toMatch(/No specialist/);
  });

  it("keeps tied multi-domain requests with JARVIS", () => {
    const decision = routeRequest("quiz rubric and bloom taxonomy");
    // bendahara: quiz, rubric = 2 ; lekir: bloom, taxonomy = 2
    expect(decision.agentId).toBe("jarvis");
    expect(decision.reason).toMatch(/coordinate/);
  });

  it("matches whole words only", () => {
    // "equality" must not trigger the "qa" keyword
    expect(routeRequest("gender equality in classrooms").scores.tuah).toBe(0);
  });

  it("supports prefix keywords", () => {
    expect(routeRequest("learning activities for week 3").scores.lekiu).toBeGreaterThan(0);
  });
});

describe("JARVIS router — outcome codes", () => {
  it("matches numbered outcome codes like CLO2/PLO10", () => {
    expect(routeRequest("map CLO2 to PLO10").scores.lekir).toBe(2);
    expect(routeRequest("please close the plot").scores.lekir).toBe(0);
  });
});

describe("routing eval set", () => {
  it("keyword router meets the recorded baseline on evals/routing.jsonl", async () => {
    const { evaluateRouting, loadRoutingCases } = await import("@/lib/agents/eval");
    const report = evaluateRouting(loadRoutingCases("evals/routing.jsonl"));
    expect(report.total).toBeGreaterThanOrEqual(46);
    // Baseline recorded in docs/AI-AGENTS.md; raise when the router improves, never lower silently.
    expect(report.accuracy).toBeGreaterThanOrEqual(0.93);
  });

  it("matches plurals", () => {
    expect(routeRequest("rewrite my CLOs").agentId).toBe("lekir");
  });
});
