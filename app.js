// =====================================================
// FILE: app.js
// Connects: NLPEngine + kb.json + InferenceEngine + A-Frame 3D
// Rule 4: 3D Explainable NLP & Reasoning HUD (XAI)
// Uses AFRAME.registerComponent() for real-time 3D updates
// =====================================================

let nlp = new NLPEngine();
let engine = new InferenceEngine();
let kbData = null;
let lastNLP = null, lastReason = null, lastFacts = null;

// Load KB on start
window.addEventListener('load', async () => {
  await engine.loadKB();
  try {
    let r = await fetch('kb.json');
    kbData = await r.json();
  } catch(e) { console.log("kb.json load for prereq:", e); }
});

// ===== AFRAME COMPONENT: HUD UPDATER (Rule 4) =====
// This is the MANDATORY AFRAME.registerComponent
// It updates the floating 3D panel in real-time
if (window.AFRAME) {
  AFRAME.registerComponent('hud-updater', {
    init: function() {
      this.hudText = document.querySelector('#hudText');
      this.hudCF = document.querySelector('#hudCF');
    },
    updateHUD: function(nlpResult, reasonResult) {
      if (!this.hudText) return;
      let t = "NLP + REASONING HUD (XAI)\n";
      t += "------------------------\n";
      if (nlpResult) {
        t += "TOKENS: " + nlpResult.tokens.join(", ") + "\n";
        t += "FILTERED: " + nlpResult.filteredTokens.join(", ") + "\n";
        t += "STEMS: " + nlpResult.stems.join(", ") + "\n";
        t += "NER: " + JSON.stringify(nlpResult.entities) + "\n";
        t += "INTENT: " + nlpResult.intent + " (Cosine=" + nlpResult.intentScore + ")\n";
        t += "POS: " + nlpResult.posTags.map(p=>p.word+"/"+p.pos).join(" ") + "\n";
      }
      if (reasonResult && reasonResult.fired) {
        t += "FIRED: " + reasonResult.fired.id + " | CF=" + reasonResult.fired.finalCF + "\n";
        t += reasonResult.fired.conclusion + "\n";
      }
      this.hudText.setAttribute('value', t);
      if (this.hudCF && reasonResult && reasonResult.fired) {
        this.hudCF.setAttribute('value', "Certainty: " + reasonResult.fired.finalCF);
        // Change color by certainty: green high, orange medium, red low
        let c = reasonResult.fired.finalCF >= 0.9 ? "#22c55e" : reasonResult.fired.finalCF >= 0.7 ? "#f59e0b" : "#ef4444";
        this.hudCF.setAttribute('color', c);
      }
    }
  });

  // Component for clickable course boxes
  AFRAME.registerComponent('course-click', {
    schema: { course: { type: 'string' } },
    init: function() {
      this.el.addEventListener('click', () => {
        selectCourse(this.data.course);
      });
    }
  });
}

// ===== MAIN ADVISOR FUNCTION =====
async function runAdvisor() {
  if (engine.rules.length === 0) await engine.loadKB();

  let queryText = document.getElementById('query').value;
  // 1. NLP PIPELINE
  let nlpResult = nlp.process(queryText);
  lastNLP = nlpResult;

  // 2. Build Facts: NLP entities + form values (form overrides if NLP didn't find)
  let facts = {
    course: nlpResult.entities.course || document.getElementById('query').value.match(/[A-Z]{2,4}\s?\d{3}/i)?.[0]?.toUpperCase() || "COM 316",
    mark: nlpResult.entities.mark ?? parseFloat(document.getElementById('mark').value),
    attendance: parseFloat(document.getElementById('attendance').value),
    examType: nlpResult.entities.examType || document.getElementById('examType').value,
    reason: nlpResult.entities.reason || document.getElementById('reason').value,
    evidence: document.getElementById('evidence').value,
    satExam: document.getElementById('satExam').value,
    prereq: document.getElementById('prereq').value,
    fees: document.getElementById('fees').value,
    nlpConfidence: nlpResult.intentScore > 0 ? Math.max(0.6, nlpResult.intentScore) : 0.9,
    intent: nlpResult.intent
  };
  lastFacts = facts;

  // 3. INFERENCE ENGINE - Backward Chaining
  let reasonResult = engine.reason(facts);
  lastReason = reasonResult;

  // 4. Update 2D Result
  let resDiv = document.getElementById('result');
  if (reasonResult.fired) {
    let f = reasonResult.fired;
    let isPos = f.goal.startsWith("eligible") || f.goal === "can_progress" || f.goal === "conditional_progress" || f.goal === "must_retake";
    resDiv.innerHTML = `<b>Course:</b> ${facts.course} | <b>Intent:</b> ${facts.intent} (Cosine ${nlpResult.intentScore})<br><br>` +
      `<span class="${isPos ? 'yes' : 'no'}">DECISION: ${f.conclusion}</span><br>` +
      `<b>Rule:</b> ${f.id} - ${f.clause}<br><b>CF:</b> ${f.finalCF} (Rule CF ${f.cf} x NLP ${facts.nlpConfidence})<br>` +
      `<b>Reason:</b> ${f.explain}<br>` +
      (reasonResult.conflict ? `<br><b>⚖️ Conflict:</b> ${reasonResult.conflict.conclusion}` : "") +
      `<br><br>Click WHY / HOW for full trace + check 3D HUD below.`;
  } else {
    resDiv.innerText = "No rule fired. Check inputs.";
  }

  // 5. Update 3D HUD in real-time via component
  let hudEl = document.querySelector('[hud-updater]');
  if (hudEl && hudEl.components && hudEl.components['hud-updater']) {
    hudEl.components['hud-updater'].updateHUD(nlpResult, reasonResult);
  }

  // 6. Update 3D boxes color based on decision
  update3DFromDecision(reasonResult, facts);
  return { nlpResult, reasonResult, facts };
}

function showWhy() {
  if (!lastNLP) { runAdvisor(); return; }
  let out = "WHY / HOW - EXPLAINABLE AI (XAI)\n\n";
  out += "=== 1. NLP PIPELINE ===\n";
  out += "Raw Text: " + lastNLP.originalText + "\n";
  out += "Tokens: " + lastNLP.tokens.join(", ") + "\n";
  out += "Translated (Swahili/Sheng->English): " + lastNLP.translatedTokens.join(", ") + "\n";
  out += "After Stop-word Removal: " + lastNLP.filteredTokens.join(", ") + "\n";
  out += "Stems: " + lastNLP.stems.join(", ") + "\n";
  out += "NER Entities: " + JSON.stringify(lastNLP.entities, null, 2) + "\n";
  out += "POS Tags: " + lastNLP.posTags.map(p => p.word + "/" + p.pos).join(" ") + "\n";
  out += "Intent Scores (TF-IDF Cosine): " + JSON.stringify(lastNLP.allScores) + "\n";
  out += "Chosen Intent: " + lastNLP.intent + " Score=" + lastNLP.intentScore + "\n\n";
  out += "=== 2. BACKWARD-CHAINING TRACE ===\n";
  out += (lastReason ? lastReason.trace.join("\n") : "No trace") + "\n\n";
  out += "=== 3. CERTAINTY ===\n";
  if (lastReason && lastReason.fired) {
    out += `Final CF = Rule CF (${lastReason.fired.cf}) x NLP Confidence (${lastFacts.nlpConfidence}) = ${lastReason.fired.finalCF}\n`;
    out += `Clause: ${lastReason.fired.clause}\n`;
  }
  document.getElementById('trace').innerText = out;
}

// ===== 3D PREREQUISITE TREE =====
function selectCourse(course) {
  if (!kbData) { alert("kb.json still loading, wait 2 sec and click again"); return; }
  let info = kbData.prerequisites[course];
  if (!info) return;
  document.getElementById('treeInfo').innerHTML = `<b>Selected: ${course}</b><br><b>Chain:</b> ${info.chain.join(" → ")}<br>${info.desc}<br>Question box updated. Click Check Eligibility.`;
  document.getElementById('query').value = `Am I eligible for special exam in ${course}? I got 38%`;
  // Highlight chain in 3D
  ["COM111","COM212","COM316","COM410"].forEach(id => {
    let el = document.getElementById("box-" + id);
    if (el) el.setAttribute("color", "#94a3b8");
  });
  info.chain.forEach(c => {
    let el = document.getElementById("box-" + c.replace(" ",""));
    if (el) el.setAttribute("color", "#facc15");
  });
}

function update3DFromDecision(reasonResult, facts) {
  // Change kiosk sign color based on decision
  let sign = document.getElementById('kioskSign');
  if (sign && reasonResult.fired) {
    let isPos = reasonResult.fired.goal.startsWith("eligible") || reasonResult.fired.goal === "can_progress";
    sign.setAttribute("color", isPos ? "#22c55e" : "#ef4444");
  }
  // Highlight selected course box
  if (facts.course) {
    let el = document.getElementById("box-" + facts.course.replace(" ",""));
    if (el) el.setAttribute("color", "#facc15");
  }
}