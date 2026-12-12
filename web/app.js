let toastTimeout;
const STORAGE_KEY = "neko-matting.diagnoses.v1";
const categoryLabels = {
  personality: "性格",
  home: "住環境",
  alone: "留守番",
  other_cats: "先住猫",
};
const temperamentValues = { calm: 1, balanced: 3, playful: 5 };
const homeSizeValues = { compact: 1, standard: 2, spacious: 3 };
const enrichmentValues = { basic: 1, some: 2, rich: 3 };
const lifeStageReasons = {
  single: "一人暮らしでは、体調不良時なども含めたケア体制を考えておくと安心です。",
  couple: "同居するパートナーと、日々の世話や通院時の役割を相談しましょう。",
  family: "子どもと猫の安全な接し方や、世話の役割分担を事前に確認しましょう。",
  senior: "将来の通院や体調変化も含め、無理なく続けられるケア体制を考えましょう。",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function getSavedDiagnoses() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveDiagnosis(diagnosis) {
  const diagnoses = [diagnosis, ...getSavedDiagnoses()].slice(0, 25);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(diagnoses));
}

function boundedScore(value) {
  return Math.max(1, Math.min(5, value));
}

function calculateResults(profile, breeds) {
  const preference = temperamentValues[profile.temperament];
  const homeSize = homeSizeValues[profile.home_size];
  const enrichment = enrichmentValues[profile.enrichment];
  const hoursAway = (profile.weekly_work_hours / 5) * (1 - profile.remote_days / 5);

  return breeds.map((breed) => {
    const personalityScore = boundedScore(5 - Math.abs(preference - breed.temperament));
    const spaceScore = boundedScore(5 - Math.abs(homeSize - breed.space_need));
    const playScore = boundedScore(5 - Math.abs(enrichment - breed.stimulation_need));
    const homeScore = (spaceScore + playScore) / 2;
    const aloneScore = boundedScore(5 - Math.trunc(Math.max(0, hoursAway - breed.independence) / 2 + 0.5));
    const catScore = profile.existing_cat ? breed.cat_social : 5;
    const categoryScores = {
      personality: personalityScore,
      home: homeScore,
      alone: aloneScore,
      other_cats: catScore,
    };
    const average = Object.values(categoryScores).reduce((sum, score) => sum + score, 0) / 4;
    const dailyHoursAway = Math.round(hoursAway * 10) / 10;
    const reasons = [
      `性格の希望との相性は${personalityScore}/5です。`,
      `住まいの広さと遊び場の条件を合わせた環境相性は${homeScore}/5です。`,
      `平日の留守番は約${dailyHoursAway}時間として計算し、相性は${aloneScore}/5です。`,
      profile.existing_cat
        ? `先住猫との相性目安は${catScore}/5です。`
        : "先住猫がいないため、この項目は全猫種を同じ条件（5/5）として比較しています。",
      lifeStageReasons[profile.life_stage],
    ];
    return {
      id: breed.id,
      name: breed.name,
      image: breed.image,
      score_status: breed.score_status || "verified",
      stars: Math.trunc(average + 0.5),
      score: Math.round(average * 100) / 100,
      category_scores: categoryScores,
      reasons,
      caution: breed.caution,
    };
  }).sort((a, b) => {
    if ((a.score_status === "provisional") !== (b.score_status === "provisional")) {
      return a.score_status === "provisional" ? 1 : -1;
    }
    if (a.score !== b.score) return b.score - a.score;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
}

function renderResults(results) {
  const container = document.querySelector("#results-list");
  if (!container) return;
  const count = document.querySelector("#result-count");
  if (!results?.length) {
    container.innerHTML = '<div class="empty-state">診断結果はまだありません。<a href="diagnosis.html">相性診断をはじめる</a></div>';
    if (count) count.textContent = "0";
    return;
  }
  if (count) count.textContent = String(results.length);
  container.innerHTML = results.map((result, index) => {
    const stars = "★".repeat(result.stars) + `<span class="empty-star">${"★".repeat(5 - result.stars)}</span>`;
    const image = result.image
      ? `<img class="result-image" src="${escapeHtml(result.image)}" alt="${escapeHtml(result.name)}の写真" loading="lazy">`
      : '<div class="result-image-placeholder">写真なし</div>';
    const rankBadge = result.score_status === "provisional"
      ? '<span class="rank-badge provisional-badge">仮評価・情報確認中</span>'
      : index === 0 ? '<span class="rank-badge">相性の目安が高い猫種</span>' : "";
    const categoryRows = Object.entries(result.category_scores)
      .map(([key, score]) => `<div class="score-item"><span>${categoryLabels[key]}</span><strong>${Number(score).toFixed(Number.isInteger(score) ? 0 : 1)}/5</strong></div>`)
      .join("");
    const reasons = result.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("");
    return `<article class="result-card ${index === 0 ? "top-result" : ""}">${image}<div class="result-main"><div class="rank-row"><span>RANK ${String(index + 1).padStart(2, "0")}</span>${rankBadge}</div><h3>${escapeHtml(result.name)}</h3><div><span class="stars">${stars}</span> <span class="score-label">${Number(result.score).toFixed(1)} / 5</span></div><div class="score-grid">${categoryRows}</div><ol class="reasons">${reasons}</ol><p class="caution-box"><strong>確認したい点：</strong>${escapeHtml(result.caution)}</p></div></article>`;
  }).join("");
  container.querySelectorAll("img").forEach((image) => {
    image.addEventListener("error", () => { image.hidden = true; }, { once: true });
  });
}

function renderBreeds(breeds) {
  const container = document.querySelector("#breed-list");
  if (!container) return;
  container.innerHTML = breeds.map((breed) => {
    const image = breed.image
      ? `<img class="breed-image" src="${escapeHtml(breed.image)}" alt="${escapeHtml(breed.name)}の写真" loading="lazy">`
      : '<span class="breed-image-placeholder">写真なし</span>';
    const details = breed.score_status === "provisional"
      ? `<p>${escapeHtml(breed.summary)}</p><p class="breed-data-status">猫種の特徴は参考情報です。相性スコアは仮評価です。</p>`
      : `<dl><dt>性格</dt><dd>${escapeHtml(breed.personality)}</dd><dt>住環境</dt><dd>${escapeHtml(breed.home)}</dd><dt>留守番</dt><dd>${escapeHtml(breed.alone)}</dd><dt>先住猫との相性</dt><dd>${escapeHtml(breed.other_cats)}</dd><dt>健康・飼育の注意</dt><dd>${escapeHtml(breed.health)}</dd></dl>`;
    const sources = breed.sources.map((source) => `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>`).join("");
    return `<details class="breed-card"><summary>${image}<div class="breed-title"><h3>${escapeHtml(breed.name)}</h3><p>${escapeHtml(breed.summary)}</p></div><span class="expand-icon">＋</span></summary><div class="breed-details">${details}<div class="source-list">${sources}</div></div></details>`;
  }).join("");
}

function formatDate(value) {
  return new Intl.DateTimeFormat("ja-JP", { dateStyle: "long", timeStyle: "short" }).format(new Date(value));
}

function renderSavedDiagnoses() {
  const container = document.querySelector("#saved-list");
  if (!container) return;
  const diagnoses = getSavedDiagnoses();
  if (!diagnoses.length) {
    container.innerHTML = '<div class="empty-state">保存した診断はまだありません。<a href="diagnosis.html">診断する</a></div>';
    return;
  }
  container.innerHTML = diagnoses.map((diagnosis) => {
    const top = diagnosis.results[0];
    const ranking = diagnosis.results.map((result, index) => `<span>${index + 1}. ${escapeHtml(result.name)} · ${Number(result.score).toFixed(1)}</span>`).join("");
    return `<details class="saved-card"><summary><span class="saved-date">${escapeHtml(formatDate(diagnosis.created_at))}</span><span class="saved-top">1位：${escapeHtml(top.name)}　${top.stars}つ星</span></summary><div class="saved-rank">${ranking}</div></details>`;
  }).join("");
}

async function loadBreeds() {
  const response = await fetch("breeds.json", { cache: "no-cache" });
  if (!response.ok) throw new Error("猫種データを読み込めませんでした。");
  return response.json();
}

async function initialize() {
  const page = document.body.dataset.page;

  if (page === "diagnosis") {
    document.querySelector("#diagnosis-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const message = document.querySelector("#diagnosis-message");
      const submit = document.querySelector("#diagnosis-submit");
      message.textContent = "";
      submit.disabled = true;
      const data = new FormData(event.currentTarget);
      const profile = {
        life_stage: data.get("life_stage"),
        weekly_work_hours: Number(data.get("weekly_work_hours")),
        remote_days: Number(data.get("remote_days")),
        home_size: data.get("home_size"),
        enrichment: data.get("enrichment"),
        temperament: data.get("temperament"),
        existing_cat: data.get("existing_cat") === "yes",
      };
      try {
        const breeds = await loadBreeds();
        const results = calculateResults(profile, breeds);
        saveDiagnosis({ id: Date.now(), created_at: new Date().toISOString(), profile, results });
        window.location.href = "results.html";
      } catch (error) {
        message.textContent = error.message || "このブラウザーでは保存できませんでした。";
      } finally {
        submit.disabled = false;
      }
    });
  }

  if (page === "results") {
    const latest = getSavedDiagnoses()[0];
    renderResults(latest?.results || []);
  }

  if (page === "breeds") {
    try {
      renderBreeds(await loadBreeds());
    } catch (error) {
      showToast(error.message);
    }
  }

  if (page === "saved") {
    renderSavedDiagnoses();
    document.querySelector("#clear-saved-button")?.addEventListener("click", () => {
      if (!window.confirm("この端末に保存した診断履歴をすべて削除しますか？")) return;
      localStorage.removeItem(STORAGE_KEY);
      renderSavedDiagnoses();
      showToast("診断履歴を削除しました。");
    });
  }
}

initialize();
