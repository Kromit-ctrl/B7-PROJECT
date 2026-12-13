// =====================================================
// COM 316 - Case Study B7
// FILE: NLPEngine.js
// Client-side NLP Pipeline
// Tokenization -> Stop-word Filtering -> Stemming/Lemmatization
// -> NER -> TF-IDF / Cosine Similarity -> Intent
// Supports: Kenyan English, Kiswahili, Sheng
// =====================================================

class NLPEngine {
  constructor() {
    // --- Stop words (English + Kiswahili + Sheng common) ---
    this.stopWords = new Set([
      "am","i","is","are","the","a","an","for","in","on","to","of","do","does",
      "can","could","please","help","me","my","ni","na","ya","wa","kwa","ni",
      "niko","uko","ako","mimi","wewe","sasa","basi","tu","ni"
    ]);

    // --- Kiswahili / Sheng -> English Dictionary ---
    // This is what makes it support Kenyan languages
    this.translationMap = {
      // Kiswahili
      "mtihani": "exam", "mitihani": "exam",
      "marudio": "retake", "rudia": "retake",
      "ziada": "supplementary", "nyongeza": "supplementary",
      "maalum": "special", "pekee": "special",
      "kuendelea": "progression", "endelea": "progression",
      "al ama": "mark", "alama": "mark",
      "mahudhurio": "attendance",
      "ugonjwa": "illness", "mgonjwa": "illness",
      "ada": "fees", "karo": "fees",
      "samahani": "sorry", "tafadhali": "please",
      "ninaweza": "can", "naweza": "can",
      // Sheng
      "mtihani": "exam", "mti": "exam",
      "sup": "supplementary", "supp": "supplementary",
      "speciali": "special", "spesho": "special",
      "kurudia": "retake", "kurudia": "retake",
      "fanya": "do", "niko": "i am",
      "nishai": "i have", "sijai": "i have not",
      "nimefail": "i failed", "nimeanguka": "i failed",
      "niko": "i am", "nafaa": "eligible",
      "naeza": "can", "kufanya": "to do"
    };

    // --- Intent Examples for TF-IDF / Cosine ---
    this.intentExamples = {
      special: "am i eligible for special exam missed exam illness medical",
      supplementary: "am i eligible for supplementary exam marginal fail 35 39",
      retake: "must i retake repeat course failed low mark",
      progression: "can i progress next year proceed next level",
      prerequisite: "what is prerequisite chain for course what do i need before",
      fees: "fees cleared payment",
      attendance: "attendance requirement"
    };
  }

  // 1. TOKENIZATION: split text into words, lowercase, remove punctuation
  tokenize(text) {
    return text.toLowerCase()
      .replace(/[^a-z0-9%\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length > 0);
  }

  // 2. TRANSLATE: Kiswahili / Sheng -> English
  translateTokens(tokens) {
    return tokens.map(t => this.translationMap[t] || t);
  }

  // 3. STOP-WORD FILTERING
  removeStopWords(tokens) {
    return tokens.filter(t => !this.stopWords.has(t));
  }

  // 4. STEMMING / LEMMATIZATION (simple rule-based)
  stem(word) {
    if (word.endsWith("ing")) return word.slice(0, -3);
    if (word.endsWith("ed")) return word.slice(0, -2);
    if (word.endsWith("es")) return word.slice(0, -2);
    if (word.endsWith("s") && word.length > 3) return word.slice(0, -1);
    if (word === "eligible") return "elig";
    if (word === "eligibility") return "elig";
    if (word === "supplementary") return "supp";
    if (word === "progression") return "progress";
    if (word === "failed") return "fail";
    if (word === "failing") return "fail";
    return word;
  }
  stemTokens(tokens) { return tokens.map(t => this.stem(t)); }

  // 5. NER - Named Entity Recognition
  extractEntities(originalText, tokens) {
    let entities = {};
    // Course Code e.g. COM 316, ICT 201
    let courseMatch = originalText.toUpperCase().match(/[A-Z]{2,4}\s?\d{3}/);
    if (courseMatch) entities.course = courseMatch[0].replace(/\s+/, " ");
    // Mark e.g. 38%, 38
    let markMatch = originalText.match(/(\d{1,3})\s?%/);
    if (markMatch) entities.mark = parseFloat(markMatch[1]);
    // Attendance
    let attMatch = originalText.match(/attendance\s*(\d{1,3})/i);
    if (attMatch) entities.attendance = parseFloat(attMatch[1]);
    // Exam Type from tokens
    if (tokens.includes("special") || tokens.includes("spesho") || tokens.includes("speciali")) entities.examType = "special";
    else if (tokens.includes("supplementary") || tokens.includes("supp") || tokens.includes("sup")) entities.examType = "supplementary";
    else if (tokens.includes("retake") || tokens.includes("repeat") || tokens.includes("rudia")) entities.examType = "retake";
    else if (tokens.includes("progression") || tokens.includes("progress") || tokens.includes("next")) entities.examType = "progression";
    // Reason
    if (tokens.includes("illness") || tokens.includes("sick") || tokens.includes("medical") || tokens.includes("ugonjwa")) entities.reason = "illness";
    else if (tokens.includes("bereavement") || tokens.includes("died")) entities.reason = "bereavement";
    return entities;
  }

  // 6. TF-IDF + COSINE SIMILARITY
  tf(tokens) {
    let map = {}; tokens.forEach(t => map[t] = (map[t] || 0) + 1);
    let len = tokens.length || 1;
    for (let k in map) map[k] = map[k] / len;
    return map;
  }
  cosine(vecA, vecB) {
    let dot = 0, magA = 0, magB = 0;
    let keys = new Set([...Object.keys(vecA), ...Object.keys(vecB)]);
    keys.forEach(k => {
      let a = vecA[k] || 0, b = vecB[k] || 0;
      dot += a * b; magA += a * a; magB += b * b;
    });
    if (magA === 0 || magB === 0) return 0;
    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
  }

  // MAIN PIPELINE - run all steps
  process(text) {
    let rawTokens = this.tokenize(text);
    let translated = this.translateTokens(rawTokens);
    let filtered = this.removeStopWords(translated);
    let stems = this.stemTokens(filtered);
    let entities = this.extractEntities(text, translated);

    // Intent via TF-IDF / Cosine
    let inputVec = this.tf(stems);
    let bestIntent = "unknown", bestScore = 0;
    let scores = {};
    for (let intent in this.intentExamples) {
      let exTokens = this.stemTokens(this.removeStopWords(this.tokenize(this.intentExamples[intent])));
      let exVec = this.tf(exTokens);
      let score = this.cosine(inputVec, exVec);
      scores[intent] = Math.round(score * 100) / 100;
      if (score > bestScore) { bestScore = score; bestIntent = intent; }
    }
    // If NER found examType, it overrides TF-IDF
    if (entities.examType) bestIntent = entities.examType;

    return {
      originalText: text,
      tokens: rawTokens,
      translatedTokens: translated,
      filteredTokens: filtered,
      stems: stems,
      entities: entities,
      intent: bestIntent,
      intentScore: Math.round(bestScore * 100) / 100,
      allScores: scores,
      // For HUD display
      posTags: filtered.map(w => ({ word: w, pos: this.guessPOS(w) }))
    };
  }

  guessPOS(word) {
    if (["eligible", "can", "am"].includes(word)) return "VERB/AUX";
    if (["special", "supplementary"].includes(word)) return "ADJ";
    if (["exam", "course", "mark"].includes(word)) return "NOUN";
    if (/^\d+$/.test(word)) return "NUM";
    return "NOUN";
  }
}

// Make it available to other files
window.NLPEngine = NLPEngine;