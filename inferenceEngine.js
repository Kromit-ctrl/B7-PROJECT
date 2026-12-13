// =====================================================
// FILE: inferenceEngine.js
// Custom Inference Engine
// Backward-Chaining + Conflict Resolution + Certainty Factors
// Loads rules from kb.json
// =====================================================

class InferenceEngine {
  constructor() {
    this.rules = [];
    this.kb = null;
    this.lastTrace = [];
    this.lastFired = null;
  }

  // Load kb.json
  async loadKB() {
    try {
      const res = await fetch('kb.json');
      this.kb = await res.json();
      this.rules = this.kb.rules;
      console.log("KB Loaded:", this.rules.length, "rules");
      return true;
    } catch (e) {
      console.error("Failed to load kb.json - you must run via Live Server or http. Error:", e);
      return false;
    }
  }

  // Check ONE condition: fact op value
  checkCondition(facts, cond) {
    let fv = facts[cond.fact];
    let v = cond.value;
    if (cond.op === "==") return fv == v;
    if (cond.op === "!=") return fv != v;
    if (cond.op === ">=") return parseFloat(fv) >= parseFloat(v);
    if (cond.op === "<=") return parseFloat(fv) <= parseFloat(v);
    if (cond.op === ">") return parseFloat(fv) > parseFloat(v);
    if (cond.op === "<") return parseFloat(fv) < parseFloat(v);
    if (cond.op === "in") return Array.isArray(v) && v.includes(fv);
    return false;
  }

  // Check ALL conditions of a rule (compound AND)
  checkRule(facts, rule) {
    let details = [];
    for (let c of rule.conditions) {
      let ok = this.checkCondition(facts, c);
      details.push(`${c.fact} ${c.op} ${JSON.stringify(c.value)} => ${ok ? "TRUE" : "FALSE"}`);
      if (!ok) return { fired: false, details };
    }
    return { fired: true, details };
  }

  // BACKWARD-CHAINING: Start from GOAL, work backwards
  backwardChain(facts, goal) {
    this.lastTrace = [];
    this.lastTrace.push(`GOAL: Prove '${goal}' for ${facts.course || "COM 316"}`);
    this.lastTrace.push(`Facts: Mark=${facts.mark}%, Attendance=${facts.attendance}%, Exam=${facts.examType}, Reason=${facts.reason}, Evidence=${facts.evidence}, Fees=${facts.fees}`);

    // Conflict Resolution: Sort by Priority DESC, then CF DESC
    // Higher priority wins. If tie, higher CF wins.
    let candidates = this.rules
      .filter(r => r.goal === goal)
      .sort((a, b) => (b.priority - a.priority) || (b.cf - a.cf));

    this.lastTrace.push(`Found ${candidates.length} rule(s) that can prove '${goal}' - sorted by Priority + CF (Conflict Resolution)`);

    for (let rule of candidates) {
      this.lastTrace.push(`\n→ Trying ${rule.id} [${rule.clause}] Priority=${rule.priority} CF=${rule.cf}`);
      this.lastTrace.push(`  ${rule.explain}`);
      let result = this.checkRule(facts, rule);
      result.details.forEach(d => this.lastTrace.push(`    - ${d}`));
      if (result.fired) {
        // Combine CF: Final CF = Rule CF * Intent Score (from NLP)
        let finalCF = Math.round(rule.cf * (facts.nlpConfidence || 1) * 100) / 100;
        this.lastTrace.push(`✓ ${rule.id} FIRED - All conditions TRUE - Final CF = ${rule.cf} x NLP ${facts.nlpConfidence || 1} = ${finalCF}`);
        this.lastFired = { ...rule, finalCF };
        return this.lastFired;
      } else {
        this.lastTrace.push(`✗ ${rule.id} FAILED - One condition FALSE`);
      }
    }
    this.lastTrace.push(`\nNo rule could prove '${goal}'`);
    return null;
  }

  // Decide which goals to try based on examType
  getGoalsFor(facts) {
    if (facts.examType === "special") return ["eligible_special", "not_eligible_special"];
    if (facts.examType === "supplementary") return ["eligible_supp", "not_eligible_supp"];
    if (facts.examType === "retake") return ["eligible_retake", "must_retake", "not_eligible_retake"];
    if (facts.examType === "progression") return ["can_progress", "conditional_progress", "not_progress"];
    return ["eligible_special"];
  }

  // Main reasoning entry
  reason(facts) {
    let goals = this.getGoalsFor(facts);
    let fired = null;
    let fullTrace = [];
    for (let g of goals) {
      fired = this.backwardChain(facts, g);
      fullTrace = fullTrace.concat(this.lastTrace);
      if (fired) break;
    }
    this.lastTrace = fullTrace;

    // Check conflict rules separately
    let conflict = null;
    for (let r of this.rules) {
      if (r.goal === "conflict_resolution") {
        let res = this.checkRule(facts, r);
        if (res.fired) { conflict = r; break; }
      }
    }
    return { fired, conflict, trace: this.lastTrace };
  }
}

window.InferenceEngine = InferenceEngine;