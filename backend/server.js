import express from "express";
import cors from "cors";
import multer from "multer";
import dotenv from "dotenv";
import pdfParse from "pdf-parse";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

const genAI = new GoogleGenerativeAI(
  process.env.GEMINI_API_KEY
);

const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash",
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/analyze", upload.single("resume"), async (req, res) => {
  try {
    const { jobDescription } = req.body;
    const resumeFile = req.file;

    if (!resumeFile) {
      return res.status(400).json({
        error: "Resume PDF is required",
      });
    }

    if (!jobDescription || jobDescription.trim().length < 20) {
      return res.status(400).json({
        error: "Job description is required (min 20 characters)",
      });
    }

    const pdfData = await pdfParse(resumeFile.buffer);
    const resumeText = pdfData.text.trim();

    if (resumeText.length < 50) {
      return res.status(400).json({
        error:
          "Could not extract readable text from this PDF. Try a different file.",
      });
    }

    const prompt = `
You are an expert technical recruiter and ATS resume analyst.

Analyze the resume against the job description.

Return ONLY valid JSON in the exact format below:

{
  "matchScore": 0,
  "summary": "",
  "matchedKeywords": [],
  "missingKeywords": [],
  "strengths": [],
  "suggestions": [],
  "atsIssues": []
}

RESUME:
${resumeText}

JOB DESCRIPTION:
${jobDescription}
`;

    const result = await model.generateContent(prompt);

    const rawText = result.response.text();

    const cleaned = rawText
      .replace(/```json/g, "")
      .replace(/```/g, "")
      .trim();

    let analysis;

    try {
      analysis = JSON.parse(cleaned);
    } catch (err) {
      console.error("Gemini Output:", cleaned);

      return res.status(502).json({
        error: "Failed to parse Gemini response",
      });
    }

    res.json({ analysis });
  } catch (err) {
    console.error("Analysis error:", err);

    res.status(500).json({
      error:
        err.message ||
        "Something went wrong during analysis",
    });
  }
});

app.listen(PORT, () => {
  console.log(
    `AI Resume Analyzer backend running on http://localhost:${PORT}`
  );
});