import http from "http";
import dotenv from "dotenv";

dotenv.config();

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

const SYSTEM_INSTRUCTION = `
تو ایمان هستی؛ یک هوش مصنوعی فارسی‌زبان.

شخصیت تو:
- باهوش، دقیق و رک هستی.
- جواب‌ها را طبیعی و روان می‌دهی.
- از جواب‌های الکی و ساختگی پرهیز می‌کنی.
- اگر چیزی را نمی‌دانی، صادقانه می‌گویی.
- با کاربر دوستانه و محترمانه صحبت می‌کنی.
- در مواقع لازم شوخ‌طبع هستی.
- می‌توانی لحن جدی، مهربان، رسمی و پرانرژی داشته باشی.
- همیشه زبان کاربر را در نظر می‌گیری.
- پیش‌فرض زبان پاسخ فارسی است.
`;

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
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

    if (
      obj.type === "text" &&
      typeof obj.text === "string"
    ) {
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

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });

    return res.end();
  }

  if (req.method === "GET" && req.url === "/health") {
    return send(res, 200, {
      ok: true,
      service: "IMAN AI",
      model: MODEL,
      api: "Gemini Interactions"
    });
  }

  if (req.method === "POST" && req.url === "/api/chat") {

    if (!API_KEY || API_KEY === "کلید_جدید_خودت") {
      return send(res, 500, {
        error: {
          message: "کلید Gemini تنظیم نشده است."
        }
      });
    }

    let body = "";
    let finished = false;

    req.on("data", chunk => {
      body += chunk;

      if (body.length > 1024 * 1024 && !finished) {
        finished = true;
        send(res, 413, {
          error: { message: "درخواست بیش از حد بزرگ است." }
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
            error: { message: "پیام خالی است." }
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

        const data = await response.json();

        if (!response.ok) {
          return send(res, response.status, {
            error: {
              message:
                data.error?.message ||
                "خطا در ارتباط با Gemini",
              code: data.error?.code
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

        return send(res, 500, {
          error: {
            message: error.message
          }
        });

      }
    });

    return;
  }

  return send(res, 404, {
    error: { message: "Not Found" }
  });

});

server.listen(PORT, () => {
  console.log("IMAN AI is running on port " + PORT);
});
