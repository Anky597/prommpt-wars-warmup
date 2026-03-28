import { GoogleGenAI, Type } from "@google/genai";

const MODEL_NAME = "gemini-3-flash-preview";

export interface HazardReport {
  id: string;
  hazard_type: string;
  severity_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  colloquial_location: string;
  is_relative_location: boolean;
  extracted_entities: string[];
  summary: string;
  timestamp: number;
  coords: { lat: number; lng: number };
  address: string;
  image?: string;
}

export async function parseMultimodalChaos(
  input: string,
  image?: string // base64
): Promise<HazardReport> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  
  const prompt = `
    You are the Aegis Rapid Response Engine. 
    Analyze the following emergency report and extract structured data.
    
    CRITICAL: 
    1. If the user refers to their current position (e.g., "here", "where I am", "right now", "near me"), set 'is_relative_location' to true.
    2. We are operating in Bangalore, India. If the user provides a location, try to extract a specific street name, building name, or cross-street.
    3. If the location is extremely vague (e.g. just "the park"), extract it but note it in the summary.
    
    Report: "${input}"
  `;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: image 
      ? { parts: [{ text: prompt }, { inlineData: { data: image.split(',')[1], mimeType: 'image/jpeg' } }] }
      : prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          hazard_type: { type: Type.STRING, description: "Type of hazard (e.g. Fallen Tree, Flooding)" },
          severity_level: { type: Type.STRING, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"] },
          colloquial_location: { type: Type.STRING, description: "Human-described location" },
          is_relative_location: { type: Type.BOOLEAN, description: "True if the location refers to the reporter's current spot" },
          extracted_entities: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Vital details like downed power lines" },
          summary: { type: Type.STRING, description: "A concise 1-sentence summary of the situation" }
        },
        required: ["hazard_type", "severity_level", "colloquial_location", "is_relative_location", "extracted_entities", "summary"]
      }
    }
  });

  return JSON.parse(response.text);
}
