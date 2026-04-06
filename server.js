"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const admin = require("firebase-admin");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const PUBLIC_DIR = path.join(__dirname, "public");

function loadServiceAccountCredential() {
  const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (inlineJson) {
    return {
      credential: admin.credential.cert(JSON.parse(inlineJson)),
      mode: "service-account-json-env",
      explicit: true
    };
  }

  const serviceAccountPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (serviceAccountPath) {
    const resolvedPath = path.resolve(serviceAccountPath);
    const raw = fs.readFileSync(resolvedPath, "utf8");
    return {
      credential: admin.credential.cert(JSON.parse(raw)),
      mode: "service-account-file",
      explicit: true
    };
  }

  return {
    credential: admin.credential.applicationDefault(),
    mode: "application-default-credentials",
    explicit: false
  };
}

function getFirebaseApp() {
  if (admin.apps.length > 0) {
    return admin.app();
  }

  const { credential, mode, explicit } = loadServiceAccountCredential();
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const app = admin.initializeApp({
    credential,
    ...(projectId ? { projectId } : {})
  });

  app.__credentialMode = mode;
  app.__explicitCredentialSource = explicit;
  return app;
}

function getFirebaseStatus() {
  try {
    const app = getFirebaseApp();
    return {
      configured: true,
      projectId: app.options.projectId || process.env.GOOGLE_CLOUD_PROJECT || null,
      credentialMode: app.__credentialMode || "unknown",
      explicitCredentialSource: Boolean(app.__explicitCredentialSource),
      warning:
        app.__explicitCredentialSource
          ? null
          : "ADC 대체 인증이 활성화되어 있습니다. 전송이 실패하면 FIREBASE_SERVICE_ACCOUNT_PATH 또는 GOOGLE_APPLICATION_CREDENTIALS를 명시적으로 설정하세요."
    };
  } catch (error) {
    return {
      configured: false,
      projectId: null,
      credentialMode: null,
      explicitCredentialSource: false,
      error: error.message
    };
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload, null, 2));
}

function normalizeTopic(topic) {
  return String(topic || "")
    .trim()
    .replace(/^\/topics\//, "");
}

function parseTokenList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(/[\r\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function sanitizeDataPayload(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return undefined;
  }

  const entries = Object.entries(data)
    .filter(([key, value]) => key)
    .map(([key, value]) => [String(key), String(value)]);

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function collectRequestBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error("요청 본문이 너무 큽니다."));
        request.destroy();
      }
    });

    request.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("요청 본문은 올바른 JSON이어야 합니다."));
      }
    });

    request.on("error", reject);
  });
}

function getContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  switch (extension) {
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    default:
      return "text/html; charset=utf-8";
  }
}

async function serveStaticFile(response, requestPath) {
  const normalizedPath = requestPath === "/" ? "/index.html" : requestPath;
  const absolutePath = path.normalize(path.join(PUBLIC_DIR, normalizedPath));

  if (!absolutePath.startsWith(PUBLIC_DIR)) {
    sendJson(response, 403, { ok: false, error: "접근이 허용되지 않은 경로입니다." });
    return;
  }

  try {
    const content = await fs.promises.readFile(absolutePath);
    response.writeHead(200, {
      "Content-Type": getContentType(absolutePath),
      "Cache-Control": "no-store"
    });
    response.end(content);
  } catch (error) {
    sendJson(response, 404, { ok: false, error: "파일을 찾을 수 없습니다." });
  }
}

async function handleSend(body, response) {
  const targetType = body.targetType === "topic" ? "topic" : "token";
  const target = String(body.target || "").trim();

  if (!target) {
    sendJson(response, 400, { ok: false, error: "대상 토큰 또는 토픽이 필요합니다." });
    return;
  }

  const topic = targetType === "topic" ? normalizeTopic(target) : null;
  const token = targetType === "token" ? target : null;

  if (targetType === "topic" && !topic) {
    sendJson(response, 400, { ok: false, error: "올바른 토픽 이름이 필요합니다." });
    return;
  }

  const data = sanitizeDataPayload(body.data);
  const title = String(body.title || "").trim();
  const notificationBody = String(body.body || "").trim();
  const imageUrl = String(body.imageUrl || "").trim();

  if (!title && !notificationBody && !data) {
    sendJson(response, 400, {
      ok: false,
      error: "알림 제목/본문 또는 최소 한 개 이상의 Data 페이로드 필드를 입력하세요."
    });
    return;
  }

  const message = {
    ...(token ? { token } : {}),
    ...(topic ? { topic } : {}),
    ...(data ? { data } : {}),
    ...(title || notificationBody || imageUrl
      ? {
          notification: {
            ...(title ? { title } : {}),
            ...(notificationBody ? { body: notificationBody } : {}),
            ...(imageUrl ? { imageUrl } : {})
          }
        }
      : {})
  };

  try {
    getFirebaseApp();
    const messageId = await admin.messaging().send(message);
    sendJson(response, 200, {
      ok: true,
      messageId,
      targetType,
      target: topic || token,
      message
    });
  } catch (error) {
    sendJson(response, 500, {
      ok: false,
      error: error.message,
      code: error.code || null
    });
  }
}

async function handleTopicSubscription(body, response) {
  const action = body.action === "unsubscribe" ? "unsubscribe" : "subscribe";
  const topic = normalizeTopic(body.topic);
  const tokens = parseTokenList(body.tokens);

  if (!topic) {
    sendJson(response, 400, { ok: false, error: "토픽 이름이 필요합니다." });
    return;
  }

  if (tokens.length === 0) {
    sendJson(response, 400, { ok: false, error: "최소 한 개 이상의 디바이스 토큰이 필요합니다." });
    return;
  }

  try {
    getFirebaseApp();
    const operation =
      action === "subscribe"
        ? admin.messaging().subscribeToTopic(tokens, topic)
        : admin.messaging().unsubscribeFromTopic(tokens, topic);

    const result = await operation;
    sendJson(response, 200, {
      ok: true,
      action,
      topic,
      tokenCount: tokens.length,
      result
    });
  } catch (error) {
    sendJson(response, 500, {
      ok: false,
      error: error.message,
      code: error.code || null
    });
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || `${HOST}:${PORT}`}`);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, {
      ok: true,
      host: HOST,
      port: PORT,
      status: getFirebaseStatus(),
      capabilities: ["token-send", "topic-send", "topic-subscribe", "topic-unsubscribe"]
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/send") {
    try {
      const body = await collectRequestBody(request);
      await handleSend(body, response);
    } catch (error) {
      sendJson(response, 400, { ok: false, error: error.message });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/topic-subscriptions") {
    try {
      const body = await collectRequestBody(request);
      await handleTopicSubscription(body, response);
    } catch (error) {
      sendJson(response, 400, { ok: false, error: error.message });
    }
    return;
  }

  if (request.method === "GET") {
    await serveStaticFile(response, url.pathname);
    return;
  }

  sendJson(response, 405, { ok: false, error: "허용되지 않은 메서드입니다." });
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    sendJson(response, 500, {
      ok: false,
      error: error.message || "예상하지 못한 서버 오류가 발생했습니다."
    });
  });
});

server.listen(PORT, HOST, () => {
  const address = `http://${HOST}:${PORT}`;
  console.log(`FCM Web Tester is running at ${address}`);
});
