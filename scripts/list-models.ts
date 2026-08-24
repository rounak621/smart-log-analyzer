import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY || "AIzaSyDntce9tcJEVY_RHrdGpT5ttGq0i_n9bi4";
const genAI = new GoogleGenerativeAI(apiKey);

async function listModels() {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash-exp", "gemini-1.5-flash-latest", "gemini-1.5-pro-latest", "gemini-pro"];
  for (const m of models) {
    try {
      const model = genAI.getGenerativeModel({ model: m });
      const res = await model.generateContent("Hello, respond in JSON: {\"status\": \"ok\"}");
      console.log(`✅ Model ${m} WORKED! Response:`, res.response.text());
      return m;
    } catch (err: any) {
      console.log(`❌ Model ${m} failed: ${err.message}`);
    }
  }
}

listModels();
