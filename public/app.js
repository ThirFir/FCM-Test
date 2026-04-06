const statusPill = document.getElementById("statusPill");
const statusHeadline = document.getElementById("statusHeadline");
const statusDetail = document.getElementById("statusDetail");
const resultMeta = document.getElementById("resultMeta");
const resultOutput = document.getElementById("resultOutput");
const sendForm = document.getElementById("sendForm");
const topicForm = document.getElementById("topicForm");
const copyResultButton = document.getElementById("copyResult");
const clearResultButton = document.getElementById("clearResult");
const clearHistoryButton = document.getElementById("clearHistory");
const targetLabel = document.getElementById("targetLabel");
const targetInput = document.getElementById("target");
const titleInput = document.getElementById("title");
const bodyInput = document.getElementById("body");
const imageUrlInput = document.getElementById("imageUrl");
const dataPayloadInput = document.getElementById("dataPayload");
const jsonPayloadPanel = document.getElementById("jsonPayloadPanel");
const keyValuePayloadPanel = document.getElementById("keyValuePayloadPanel");
const dataModeInputs = Array.from(document.querySelectorAll('input[name="dataMode"]'));
const dataKeyValueRows = document.getElementById("dataKeyValueRows");
const addDataRowButton = document.getElementById("addDataRow");
const topicNameInput = document.getElementById("topicName");
const topicTokenRows = document.getElementById("topicTokenRows");
const addTopicTokenButton = document.getElementById("addTopicToken");
const sendButton = document.getElementById("sendButton");
const topicActionButtons = Array.from(document.querySelectorAll("[data-topic-action]"));
const historyEmpty = document.getElementById("historyEmpty");
const historyList = document.getElementById("historyList");
const defaultDataPayload = `{
  "screen": "주문목록",
  "source": "로컬-테스터"
}`;
const defaultDataKeyValueEntries = [
  { key: "screen", value: "주문목록" },
  { key: "source", value: "로컬-테스터" }
];
const RESULT_HISTORY_STORAGE_KEY = "fcm-web-tester-result-history";
const MAX_RESULT_HISTORY = 20;

function createEmptyDataEntry() {
  return { key: "", value: "" };
}

function cloneDataEntries(entries = []) {
  return entries.map((entry) => ({
    key: entry?.key ?? "",
    value: entry?.value ?? ""
  }));
}

function createEmptyTopicTokenEntry() {
  return { token: "" };
}

function cloneTopicTokenEntries(entries = []) {
  return entries.map((entry) => ({
    token: entry?.token ?? ""
  }));
}

function getSelectedTargetType() {
  return new FormData(sendForm).get("targetType") || "token";
}

function getSelectedDataMode() {
  return new FormData(sendForm).get("dataMode") || "json";
}

function readDataKeyValueEntries() {
  return Array.from(dataKeyValueRows.querySelectorAll("[data-data-row]")).map((row) => ({
    key: row.querySelector('[data-entry-field="key"]').value,
    value: row.querySelector('[data-entry-field="value"]').value
  }));
}

function createDataKeyValueRow(entry, index, allowRemove) {
  const row = document.createElement("div");
  row.className = "key-value-row";
  row.dataset.dataRow = String(index);

  const keyInput = document.createElement("input");
  keyInput.type = "text";
  keyInput.placeholder = "key";
  keyInput.className = "key-value-input";
  keyInput.dataset.entryField = "key";
  keyInput.value = entry.key;

  const valueInput = document.createElement("input");
  valueInput.type = "text";
  valueInput.placeholder = "value";
  valueInput.className = "key-value-input";
  valueInput.dataset.entryField = "value";
  valueInput.value = entry.value;

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "ghost-button compact-button key-value-remove";
  removeButton.dataset.removeDataRow = String(index);
  removeButton.textContent = "삭제";
  removeButton.disabled = !allowRemove;

  row.append(keyInput, valueInput, removeButton);
  return row;
}

function readTopicTokenDraftEntries() {
  return Array.from(topicTokenRows.querySelectorAll("[data-topic-token-row]")).map((row) => ({
    token: row.querySelector('[data-topic-token-field="token"]').value
  }));
}

function readTopicTokenValues() {
  return readTopicTokenDraftEntries()
    .map((entry) => entry.token.trim())
    .filter(Boolean);
}

function createTopicTokenRow(entry, index, allowRemove) {
  const row = document.createElement("div");
  row.className = "token-row";
  row.dataset.topicTokenRow = String(index);

  const tokenInput = document.createElement("input");
  tokenInput.type = "text";
  tokenInput.placeholder = "디바이스 토큰";
  tokenInput.className = "token-row-input";
  tokenInput.dataset.topicTokenField = "token";
  tokenInput.value = entry.token;

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "ghost-button compact-button token-row-remove";
  removeButton.dataset.removeTopicToken = String(index);
  removeButton.textContent = "삭제";
  removeButton.disabled = !allowRemove;

  row.append(tokenInput, removeButton);
  return row;
}

function renderDataKeyValueRows(entries) {
  const nextEntries = cloneDataEntries(entries);
  const safeEntries = nextEntries.length > 0 ? nextEntries : [createEmptyDataEntry()];
  const allowRemove = safeEntries.length > 1;

  dataKeyValueRows.replaceChildren(
    ...safeEntries.map((entry, index) => createDataKeyValueRow(entry, index, allowRemove))
  );
}

function renderTopicTokenRows(entries) {
  const nextEntries = cloneTopicTokenEntries(entries);
  const safeEntries = nextEntries.length > 0 ? nextEntries : [createEmptyTopicTokenEntry()];
  const allowRemove = safeEntries.length > 1;

  topicTokenRows.replaceChildren(
    ...safeEntries.map((entry, index) => createTopicTokenRow(entry, index, allowRemove))
  );
}

let activeTargetType = getSelectedTargetType();
const targetDrafts = {
  token: activeTargetType === "token" ? targetInput.value : "",
  topic: activeTargetType === "topic" ? targetInput.value : ""
};
let snackbarTimeoutId = null;
let resultHistory = [];
let activeHistoryId = null;

function requestTime() {
  return new Date().toLocaleString();
}

function formatHistoryTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString();
}

function setResult(label, payload, timestamp = Date.now()) {
  resultMeta.textContent = `${formatHistoryTimestamp(timestamp)} | ${label}`;
  resultOutput.textContent = JSON.stringify(payload, null, 2);
}

function setStatusHeadline(text = "") {
  statusHeadline.textContent = text;
  statusHeadline.hidden = !text;
}

function getSnackbarHost() {
  let host = document.querySelector(".snackbar-host");
  if (host) {
    return host;
  }

  host = document.createElement("div");
  host.className = "snackbar-host";
  document.body.append(host);
  return host;
}

function showSnackbar(message, tone = "default") {
  const host = getSnackbarHost();
  const snackbar = document.createElement("div");
  snackbar.className = tone === "error" ? "snackbar error" : "snackbar";
  snackbar.textContent = message;

  host.replaceChildren(snackbar);

  if (snackbarTimeoutId) {
    window.clearTimeout(snackbarTimeoutId);
  }

  snackbarTimeoutId = window.setTimeout(() => {
    snackbar.remove();
    snackbarTimeoutId = null;
  }, 1800);
}

function triggerButtonRipple(button, x, y) {
  button.style.setProperty("--ripple-x", `${x}px`);
  button.style.setProperty("--ripple-y", `${y}px`);
  button.classList.remove("is-rippling");

  // Restart the ripple animation when the same button is pressed repeatedly.
  void button.offsetWidth;

  button.classList.add("is-rippling");
}

function resetResult() {
  resultMeta.textContent = "요청 결과가 여기에 표시됩니다.";
  resultOutput.textContent = JSON.stringify(
    {
      hint: "응답 JSON이 여기에 표시됩니다."
    },
    null,
    2
  );
}

function loadResultHistory() {
  try {
    const raw = window.localStorage.getItem(RESULT_HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((entry) => entry && typeof entry === "object")
      .slice(0, MAX_RESULT_HISTORY);
  } catch (error) {
    return [];
  }
}

function persistResultHistory() {
  try {
    window.localStorage.setItem(
      RESULT_HISTORY_STORAGE_KEY,
      JSON.stringify(resultHistory.slice(0, MAX_RESULT_HISTORY))
    );
  } catch (error) {
    // Ignore storage failures and keep in-memory history only.
  }
}

function truncateHistoryText(text, maxLength = 72) {
  const value = String(text || "").trim();
  if (!value) {
    return "";
  }

  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function createHistorySummary(payload) {
  if (payload?.targetType) {
    const targetLabelText = payload.targetType === "topic" ? "토픽" : "토큰";
    return `${targetLabelText} · ${truncateHistoryText(payload.target)}`;
  }

  if (payload?.topic && payload?.action) {
    const actionLabel = payload.action === "unsubscribe" ? "구독 해제" : "구독";
    const tokenCount = Number(payload.tokenCount || 0);
    return `${actionLabel} · ${payload.topic}${tokenCount ? ` · ${tokenCount}개` : ""}`;
  }

  if (payload?.error) {
    return truncateHistoryText(payload.error);
  }

  return truncateHistoryText(JSON.stringify(payload));
}

function createHistoryEntry(label, payload) {
  return {
    id: window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    label,
    payload,
    timestamp: Date.now(),
    ok: Boolean(payload?.ok),
    summary: createHistorySummary(payload)
  };
}

function setActiveHistory(entryId) {
  activeHistoryId = entryId;
  historyList.querySelectorAll("[data-history-id]").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.historyId === entryId);
  });
}

function showHistoryEntry(entry) {
  if (!entry) {
    activeHistoryId = null;
    resetResult();
    setActiveHistory(null);
    return;
  }

  setResult(entry.label, entry.payload, entry.timestamp);
  setActiveHistory(entry.id);
}

function renderResultHistory() {
  historyEmpty.hidden = resultHistory.length > 0;
  clearHistoryButton.disabled = resultHistory.length === 0;

  historyList.replaceChildren(
    ...resultHistory.map((entry) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `history-item ${entry.ok ? "is-success" : "is-error"}`;
      if (entry.id === activeHistoryId) {
        item.classList.add("is-active");
      }
      item.dataset.historyId = entry.id;

      const top = document.createElement("div");
      top.className = "history-item-top";

      const title = document.createElement("span");
      title.className = "history-item-title";
      title.textContent = entry.label;

      const time = document.createElement("span");
      time.className = "history-item-time";
      time.textContent = formatHistoryTimestamp(entry.timestamp);

      top.append(title, time);

      const summary = document.createElement("div");
      summary.className = "history-item-summary";
      summary.textContent = entry.summary || "상세 결과 보기";

      item.append(top, summary);
      return item;
    })
  );
}

function recordResult(label, payload) {
  const entry = createHistoryEntry(label, payload);
  resultHistory = [entry, ...resultHistory].slice(0, MAX_RESULT_HISTORY);
  persistResultHistory();
  renderResultHistory();
  showHistoryEntry(entry);
}

async function requestJson(url, options) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json"
    },
    ...options
  });

  const payload = await response.json();
  if (!response.ok) {
    throw payload;
  }

  return payload;
}

function updateTargetUi() {
  const selectedType = activeTargetType;

  if (selectedType === "topic") {
    targetLabel.textContent = "토픽 이름";
    targetInput.placeholder = "예: launch-announcements";
    return;
  }

  targetLabel.textContent = "디바이스 토큰";
  targetInput.placeholder = "FCM 디바이스 토큰을 붙여넣으세요";
}

function setKeyValueControlsDisabled(disabled) {
  addDataRowButton.disabled = disabled;

  keyValuePayloadPanel
    .querySelectorAll('input, button[data-remove-data-row]')
    .forEach((element) => {
      element.disabled = disabled;
    });
}

function syncDataPayloadUi() {
  const selectedMode = getSelectedDataMode();
  const jsonMode = selectedMode === "json";

  jsonPayloadPanel.hidden = !jsonMode;
  keyValuePayloadPanel.hidden = jsonMode;
  dataPayloadInput.disabled = !jsonMode;
  setKeyValueControlsDisabled(jsonMode);
}

function setBusy(buttons, busy, pendingLabelMap = new Map()) {
  buttons.forEach((button) => {
    if (!button.dataset.idleLabel) {
      button.dataset.idleLabel = button.textContent;
    }

    button.disabled = busy;
    button.textContent = busy
      ? pendingLabelMap.get(button) || "처리 중..."
      : button.dataset.idleLabel;
  });
}

async function refreshStatus() {
  try {
    const payload = await requestJson("/api/health", { method: "GET" });
    const configured = payload.status?.configured;
    const explicit = payload.status?.explicitCredentialSource;

    if (configured && explicit) {
      statusPill.textContent = "준비됨";
      statusPill.className = "status-pill ready";
      setStatusHeadline("");
      statusDetail.textContent = `프로젝트: ${
        payload.status.projectId || "감지되지 않음"
      } | 자격 증명 방식: ${payload.status.credentialMode || "알 수 없음"}`;
    } else if (configured) {
      statusPill.textContent = "확인 필요";
      statusPill.className = "status-pill pending";
      setStatusHeadline("");
      statusDetail.textContent = payload.status.warning
        ? payload.status.warning
        : "명시적인 서비스 계정 경로를 지정하는 편이 더 안전합니다.";
    } else {
      statusPill.textContent = "오류";
      statusPill.className = "status-pill error";
      setStatusHeadline("서버 사용 불가");
      statusDetail.textContent = payload.status?.error || "자격 증명을 확인하세요.";
    }
  } catch (error) {
    statusPill.textContent = "오프라인";
    statusPill.className = "status-pill error";
    setStatusHeadline("서버 연결 실패");
    statusDetail.textContent = error?.error || "로컬 서버에 연결할 수 없습니다.";
  }
}

function parseDataPayload() {
  const selectedMode = getSelectedDataMode();

  if (selectedMode === "keyValue") {
    const entries = readDataKeyValueEntries();
    const payload = {};
    let hasEntry = false;

    entries.forEach((entry) => {
      const key = entry.key.trim();
      const value = entry.value;

      if (!key && value.trim() === "") {
        return;
      }

      if (!key) {
        throw {
          ok: false,
          error: "Key / Value 모드에서는 모든 항목에 키가 필요합니다."
        };
      }

      if (Object.prototype.hasOwnProperty.call(payload, key)) {
        throw {
          ok: false,
          error: "중복된 키는 사용할 수 없습니다.",
          details: key
        };
      }

      payload[key] = value;
      hasEntry = true;
    });

    return hasEntry ? payload : undefined;
  }

  const raw = dataPayloadInput.value.trim();

  if (!raw) {
    return undefined;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw {
      ok: false,
      error: "Data 페이로드는 올바른 JSON 형식이어야 합니다.",
      details: error.message
    };
  }
}

function saveActiveTargetDraft() {
  targetDrafts[activeTargetType] = targetInput.value;
}

function switchSendTarget(nextTargetType) {
  if (nextTargetType === activeTargetType) {
    return;
  }

  saveActiveTargetDraft();
  activeTargetType = nextTargetType;
  targetInput.value = targetDrafts[activeTargetType] || "";
  updateTargetUi();
}

sendForm.addEventListener("input", (event) => {
  if (event.target.name === "target") {
    saveActiveTargetDraft();
  }
});

sendForm.addEventListener("change", (event) => {
  if (event.target.name === "targetType") {
    switchSendTarget(event.target.value);
    return;
  }

  if (event.target.name === "dataMode") {
    syncDataPayloadUi();
  }
});

dataKeyValueRows.addEventListener("click", (event) => {
  const removeButton = event.target.closest("[data-remove-data-row]");
  if (!removeButton) {
    return;
  }

  const removeIndex = Number(removeButton.dataset.removeDataRow);
  const nextEntries = readDataKeyValueEntries().filter((_, index) => index !== removeIndex);

  renderDataKeyValueRows(nextEntries);
});

addDataRowButton.addEventListener("click", () => {
  const nextEntries = [...readDataKeyValueEntries(), createEmptyDataEntry()];
  renderDataKeyValueRows(nextEntries);

  const rows = dataKeyValueRows.querySelectorAll("[data-data-row]");
  const lastRow = rows[rows.length - 1];
  lastRow?.querySelector('[data-entry-field="key"]')?.focus();
});

sendForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    setBusy([sendButton], true, new Map([[sendButton, "전송 중..."]]));

    const formData = new FormData(sendForm);
    const payload = {
      targetType: formData.get("targetType"),
      target: formData.get("target"),
      title: formData.get("title"),
      body: formData.get("body"),
      imageUrl: formData.get("imageUrl"),
      data: parseDataPayload()
    };

    const result = await requestJson("/api/send", {
      method: "POST",
      body: JSON.stringify(payload)
    });

    recordResult("전송", result);
    refreshStatus();
  } catch (error) {
    recordResult("전송 오류", error);
  } finally {
    setBusy([sendButton], false);
  }
});

topicForm.addEventListener("click", async (event) => {
  const action = event.target.dataset.topicAction;
  if (!action) {
    return;
  }

  const pendingLabels = new Map(
    topicActionButtons.map((button) => [
      button,
      button.dataset.topicAction === action ? "처리 중..." : button.textContent
    ])
  );

  try {
    setBusy(topicActionButtons, true, pendingLabels);

    const payload = {
      action,
      topic: topicNameInput.value,
      tokens: readTopicTokenValues()
    };

    const result = await requestJson("/api/topic-subscriptions", {
      method: "POST",
      body: JSON.stringify(payload)
    });

    recordResult(action === "subscribe" ? "구독" : "구독 해제", result);
    refreshStatus();
  } catch (error) {
    recordResult(action === "subscribe" ? "구독 오류" : "구독 해제 오류", error);
  } finally {
    setBusy(topicActionButtons, false);
  }
});

topicTokenRows.addEventListener("click", (event) => {
  const removeButton = event.target.closest("[data-remove-topic-token]");
  if (!removeButton) {
    return;
  }

  const removeIndex = Number(removeButton.dataset.removeTopicToken);
  const nextEntries = readTopicTokenDraftEntries().filter((_, index) => index !== removeIndex);

  renderTopicTokenRows(nextEntries);
});

addTopicTokenButton.addEventListener("click", () => {
  const nextEntries = [...readTopicTokenDraftEntries(), createEmptyTopicTokenEntry()];
  renderTopicTokenRows(nextEntries);

  const rows = topicTokenRows.querySelectorAll("[data-topic-token-row]");
  const lastRow = rows[rows.length - 1];
  lastRow?.querySelector('[data-topic-token-field="token"]')?.focus();
});

copyResultButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(resultOutput.textContent);
    showSnackbar("결과를 복사했습니다.");
  } catch (error) {
    showSnackbar("복사하지 못했습니다.", "error");
  }
});

clearResultButton.addEventListener("click", resetResult);
clearResultButton.addEventListener("click", () => {
  activeHistoryId = null;
  renderResultHistory();
});

clearHistoryButton.addEventListener("click", () => {
  resultHistory = [];
  activeHistoryId = null;
  persistResultHistory();
  renderResultHistory();
  resetResult();
  showSnackbar("지난 결과를 비웠습니다.");
});

historyList.addEventListener("click", (event) => {
  const item = event.target.closest("[data-history-id]");
  if (!item) {
    return;
  }

  const entry = resultHistory.find((historyEntry) => historyEntry.id === item.dataset.historyId);
  if (!entry) {
    return;
  }

  showHistoryEntry(entry);
});

document.addEventListener("pointerdown", (event) => {
  const button = event.target.closest("button");
  if (!button || button.disabled) {
    return;
  }

  const rect = button.getBoundingClientRect();
  triggerButtonRipple(button, event.clientX - rect.left, event.clientY - rect.top);
});

document.addEventListener("keydown", (event) => {
  if (!(event.target instanceof HTMLButtonElement) || event.target.disabled) {
    return;
  }

  if (event.key !== "Enter" && event.key !== " ") {
    return;
  }

  const rect = event.target.getBoundingClientRect();
  triggerButtonRipple(event.target, rect.width / 2, rect.height / 2);
});

document.addEventListener("animationend", (event) => {
  if (event.animationName !== "button-ripple") {
    return;
  }

  const button = event.target.closest("button");
  button?.classList.remove("is-rippling");
});

resultHistory = loadResultHistory();
dataPayloadInput.value = dataPayloadInput.value || defaultDataPayload;
renderDataKeyValueRows(defaultDataKeyValueEntries);
syncDataPayloadUi();
renderTopicTokenRows([]);
updateTargetUi();
renderResultHistory();
showHistoryEntry(resultHistory[0] || null);
refreshStatus();
