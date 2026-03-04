import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  ParsedForm16Data,
  FORM16_EXTRACTION_PROMPT,
  parseGeminiResponse,
  ALLOWED_FILE_TYPES,
  MAX_FILE_SIZE,
} from "@/app/utils/documentParser";
import { checkRateLimit, getClientIp } from "@/app/utils/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

const apiKey = process.env.GEMINI_API_KEY;

const visionModelNames = [
  "gemini-1.5-pro",
  "gemini-2.5-pro",
  "gemini-3-pro-preview",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-exp",
  "gemini-1.5-flash",
];

const MAX_MODEL_ATTEMPTS = 4;
const MODEL_TIMEOUT_MS = 25_000;

function detectMimeFromMagic(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;

  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return "application/pdf";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 12) {
    const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (riff === "RIFF" && webp === "WEBP") {
      return "image/webp";
    }
  }
  return null;
}

async function generateWithTimeout(
  model: ReturnType<GoogleGenerativeAI["getGenerativeModel"]>,
  content: Parameters<
    ReturnType<GoogleGenerativeAI["getGenerativeModel"]>["generateContent"]
  >[0]
) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      model.generateContent(content),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(`Model timeout after ${MODEL_TIMEOUT_MS}ms`)),
          MODEL_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`parse:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      const res = NextResponse.json(
        {
          success: false,
          error: `Too many uploads. Please retry after ${rate.retryAfterSec} seconds.`,
        },
        { status: 429 }
      );
      res.headers.set("Retry-After", String(rate.retryAfterSec));
      res.headers.set("X-RateLimit-Remaining", "0");
      return res;
    }

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "GEMINI_API_KEY not configured" },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json(
        { success: false, error: "No file uploaded" },
        { status: 400 }
      );
    }

    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid file type: ${file.type}. Allowed: PDF, JPG, PNG, WebP`,
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: `File too large: ${(file.size / 1024 / 1024).toFixed(2)}MB. Maximum: ${(MAX_FILE_SIZE / 1024 / 1024).toFixed(0)}MB`,
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detectedMime = detectMimeFromMagic(bytes);
    const normalizedMime = file.type === "image/jpg" ? "image/jpeg" : file.type;
    if (!detectedMime || detectedMime !== normalizedMime) {
      return NextResponse.json(
        {
          success: false,
          error: "File signature does not match the declared file type.",
        },
        { status: 400 }
      );
    }

    const base64Data = Buffer.from(arrayBuffer).toString("base64");
    const imagePart = {
      inlineData: {
        data: base64Data,
        mimeType: normalizedMime,
      },
    };

    const genAI = new GoogleGenerativeAI(apiKey);
    let result: Awaited<ReturnType<ReturnType<GoogleGenerativeAI["getGenerativeModel"]>["generateContent"]>> | null = null;
    let modelName = "";

    for (const name of visionModelNames.slice(0, MAX_MODEL_ATTEMPTS)) {
      try {
        console.log(`Attempting parsing with model: ${name}`);
        const model = genAI.getGenerativeModel({ model: name });
        result = await generateWithTimeout(model, [FORM16_EXTRACTION_PROMPT, imagePart]);
        modelName = name;
        break;
      } catch (err: unknown) {
        console.warn(`Failed with ${name}:`, err instanceof Error ? err.message : String(err));
      }
    }

    if (!result) {
      return NextResponse.json(
        { success: false, error: "All available Gemini models failed to process the document." },
        { status: 500 }
      );
    }

    const responseText = result.response.text();
    const parsedData: ParsedForm16Data = parseGeminiResponse(responseText);

    const keyFields = [
      parsedData.grossSalary,
      parsedData.basicSalary,
      parsedData.deduction80c,
      parsedData.deduction80d,
      parsedData.npsContribution,
      parsedData.homeLoanInterest,
      parsedData.totalTaxDeducted,
    ];
    const foundFields = keyFields.filter((f) => f !== null).length;
    const confidence = Math.round((foundFields / keyFields.length) * 100);
    const warnings: string[] = [];

    const hasAnyUsefulData = Object.values(parsedData).some(
      (v) => v !== null && (!Array.isArray(v) || v.length > 0)
    );
    if (!hasAnyUsefulData) {
      return NextResponse.json(
        {
          success: false,
          error: "Could not reliably extract data from this Form 16. Please upload a clearer file.",
        },
        { status: 422 }
      );
    }

    if (confidence < 66) {
      warnings.push("Extraction is partial; please verify values before calculating tax.");
    }
    if (parsedData.additionalSections.length > 0) {
      warnings.push("Additional Form 16 sections were detected and will be used in AI advice context.");
    }

    const res = NextResponse.json({
      success: true,
      model: modelName,
      fileName: file.name,
      fileType: file.type,
      data: parsedData,
      confidence,
      warnings,
      message:
        confidence >= 66
          ? "Form 16 parsed successfully"
          : "Partial extraction - please verify fields",
    });
    res.headers.set("X-RateLimit-Remaining", String(rate.remaining));
    return res;
  } catch (error: unknown) {
    console.error("Document parsing error:", error);

    const errorMessage =
      error instanceof Error ? error.message : "Failed to parse document";

    if (errorMessage.includes("API_KEY")) {
      return NextResponse.json(
        { success: false, error: "Invalid Gemini API key" },
        { status: 401 }
      );
    }

    if (errorMessage.includes("quota") || errorMessage.includes("RESOURCE_EXHAUSTED")) {
      return NextResponse.json(
        { success: false, error: "API quota exceeded. Please try again later." },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    message: "POST a Form 16 file to this endpoint for parsing",
    accepts: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    maxSize: `${(MAX_FILE_SIZE / 1024 / 1024).toFixed(0)}MB`,
  });
}
