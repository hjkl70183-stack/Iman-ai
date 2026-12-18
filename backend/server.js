import http from "http";
import dotenv from "dotenv";

dotenv.config();

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

const SYSTEM_INSTRUCTION = `
تو ایمان هستی؛ یک هوش مصنوعی فارسی‌زبان.
باهوش، دقیق، رک، صادق و خوش‌برخورد باش.
از ساختن اطلاعات غیرواقعی خودداری کن.
اگر چیزی را نمی‌دانی، صادقانه بگو.
پاسخ‌ها را طبیعی و روان و پیش‌فرض به زبان فارسی ارائه بده.
`;

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });

  res.end(JSON.stringify(data));
}

function extractText(data) {
  if (typeof data.output_text === "string") {
    return data.output_text;
  }

  const texts = [];

  function scan(obj) {
    if (!obj) return;

    if (Array.isArray(obj)) {
      obj.forEach(scan);
      return;
    }

    if (typeof obj !== "object") return;

    if (obj.type === "text" && typeof obj.text === "string") {
      texts.push(obj.text);
    }

    for (const [key, value] of Object.entries(obj)) {
      if (key !== "input" && key !== "text") {
        scan(value);
      }
    }
  }

  scan(data.output);
  scan(data.steps);

  return [...new Set(texts)].join("\n").trim();
}

const server = http.createServer((req, res) => {
  const pathname = new URL(
    req.url,
    "http://localhost"
  ).pathname.replace(/\/+$/, "") || "/";

  console.log("REQUEST:", req.method, pathname);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });

    return res.end();
  }

  // وضعیت سرور
  if (
    req.method === "GET" &&
    (pathname === "/health" || pathname === "/")
  ) {
    return send(res, 200, {
      ok: true,
      service: "IMAN AI",
      model: MODEL,
      api: "Gemini Interactions",
      status: "online"
    });
  }

  // دریافت پیام از سایت
  if (req.method === "POST" && pathname === "/api/chat") {

    if (!API_KEY) {
      return send(res, 500, {
        error: {
          message: "کلید Gemini در تنظیمات Render تنظیم نشده است."
        }
      });
    }

    let body = "";
    let finished = false;

    req.on("data", chunk => {
      if (finished) return;

      body += chunk.toString();

      if (body.length > 1024 * 1024) {
        finished = true;

        send(res, 413, {
          error: {
            message: "درخواست بیش از حد بزرگ است."
          }
        });

        req.destroy();
      }
    });

    req.on("end", async () => {
      if (finished) return;

      try {
        const input = JSON.parse(body || "{}");

        if (
          typeof input.input !== "string" ||
          !input.input.trim()
        ) {
          return send(res, 400, {
            error: {
              message: "پیام خالی است."
            }
          });
        }

        const response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": API_KEY
            },
            body: JSON.stringify({
              model: input.model || MODEL,
              input: input.input,
              system_instruction: SYSTEM_INSTRUCTION,
              store: false
            })
          }
        );

        const responseText = await response.text();

        let data;

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error("پاسخ Gemini قابل خواندن نیست.");
        }

        if (!response.ok) {
          return send(res, response.status, {
            error: {
              message:
                data.error?.message ||
                "خطا در ارتباط با Gemini",
              code: data.error?.code || response.status
            }
          });
        }

        const answer = extractText(data);

        return send(res, 200, {
          ok: true,
          model: MODEL,
          answer: answer || "پاسخی دریافت نشد.",
          interaction: data.id || null
        });

      } catch (error) {
        console.error("CHAT ERROR:", error);

        return send(res, 500, {
          error: {
            message: error.message || "خطای داخلی سرور"
          }
        });
      }
    });

    return;
  }

  return send(res, 404, {
    error: {
      message: "مسیر پیدا نشد.",
      requestedPath: pathname
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("IMAN AI is running on port " + PORT);
});
