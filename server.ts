import express from "express";
import { GoogleGenAI } from "@google/genai";
import { VertexAI } from "@google-cloud/vertexai";
import path from "path";
import { fileURLToPath } from "url";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import firebaseConfig from "./firebase-applet-config.json" with { type: "json" };

// Initialize Firebase Admin
if (!admin.apps.length) {
  admin.initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const db = firebaseConfig.firestoreDatabaseId 
  ? getFirestore(admin.app(), firebaseConfig.firestoreDatabaseId)
  : getFirestore(admin.app());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Note: In a real production app, we would use a service account for firebase-admin.
// For this environment, we will use the client SDK or environment-based auth if available.
// However, since we need to query across users in a webhook, we'll implement a robust
// matching logic.

// Helper to get AI Response (Supports Vertex AI and Standard Gemini)
async function getAIResponse(prompt: string, userKey?: string) {
  const gcpProjectId = process.env.GCP_PROJECT_ID;
  const gcpLocation = process.env.GCP_LOCATION || 'us-central1';
  const serverKey = process.env.GEMINI_API_KEY;
  const apiKey = userKey || serverKey;

  // Use Vertex AI if configured
  if (gcpProjectId && !userKey) {
    console.log("[AI] Using Vertex AI...");
    
    // Check if we have a service account JSON key in the environment
    const saKeyEnv = process.env.GCP_SA_KEY;
    const vertexOptions: any = { project: gcpProjectId, location: gcpLocation };
    
    if (saKeyEnv) {
      try {
        const credentials = JSON.parse(saKeyEnv);
        // Pass the parsed credentials to GoogleAuthOptions
        vertexOptions.googleAuthOptions = { credentials };
      } catch (e) {
        console.error("Failed to parse GCP_SA_KEY json", e);
      }
    }

    const vertex_ai = new VertexAI(vertexOptions);
    const model = vertex_ai.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response;
    return response.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }

  // Fallback to standard Gemini API
  if (apiKey) {
    console.log("[AI] Using Standard Gemini API...");
    const ai = new GoogleGenAI({ apiKey });
    const result = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt
    });
    return result.text || "";
  }

  throw new Error("AI not configured. Missing GCP_PROJECT_ID or GEMINI_API_KEY.");
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // AI Strategy Endpoint (Used by the frontend to offload AI logic)
  app.post("/api/ai/strategy", async (req, res) => {
    try {
      const { context } = req.body;
      if (!context) return res.status(400).json({ error: "Context required" });

      const prompt = `
        Eres el Jefe de Operaciones Financieras de Ariel, un profesional ocupado que busca Libertad Mental.
        Analiza su 'Historia Clínica Financiera' actual:
        ${JSON.stringify(context, null, 2)}
        
        INSTRUCCIONES ESTRATÉGICAS:
        1. Propón una 'Distribución Logística' EXACTA. Di cuánto transferir de qué cuenta a cuál.
        2. PRIORIDAD MÁXIMA: 'Blindaje de las Nenas' (Jimena y Valentina). Sugiere un monto específico según el saldo.
        3. DEUDA: Analiza las tarjetas. Si hay saldo en BNF/Itaú, ordena el pago inmediato de las que vencen pronto.
        4. BENEFICIOS: Revisa el catálogo de beneficios. 
        5. OCIO & ETIQUETADO: Analiza los 'tags' de las transacciones recientes. Identifica fugas de capital.
        6. GARANTÍAS: Revisa las garantías activas. 
        7. Tono: Ejecutivo, directo, sin relleno. Usa Markdown profesional.
        8. Agrega un 'Diagnóstico de Salud Financiera' (0-100%).
      `;

      const aiText = await getAIResponse(prompt);
      res.json({ strategy: aiText });
    } catch (error: any) {
      console.error("Strategy AI Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // AI Parse Endpoint (Used for manual scan text)
  app.post("/api/ai/parse", async (req, res) => {
    try {
      const { text } = req.body;
      if (!text) return res.status(400).json({ error: "Text required" });

      const prompt = `
        Analiza el siguiente texto de una notificación bancaria y extrae la información financiera en formato JSON técnico.
        Texto: "${text}"
        
        Devuelve estrictamente un JSON con campos específicos:
        {
          "amount": número,
          "detectedAccount": "BNF" | "Itaú" | "Ueno" | "Continental" | "Otro",
          "detectedCategory": "Salario" | "Supermercado" | "Transferencia" | "Ocio" | "Varios",
          "rawText": "resumen del movimiento"
        }
      `;

      const aiText = await getAIResponse(prompt);
      const cleaned = aiText.replace(/```json|```/g, '').trim();
      res.json(JSON.parse(cleaned));
    } catch (error: any) {
      console.error("Parse AI Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Webhook for External Radar (SMS, Notifications via Tasker/MacroDroid)
  app.post("/api/webhook/radar", async (req, res) => {
    try {
      const { text, token, apiKey: userProvidedKey } = req.body;
      const serverKey = process.env.GEMINI_API_KEY;
      const apiKey = userProvidedKey || serverKey;

      if (!text || !token) {
        return res.status(400).json({ error: "Missing text or token" });
      }

      if (!apiKey) {
        return res.status(500).json({ error: "AI not configured" });
      }

      console.log(`[Radar] Received message for token: ${token.substring(0, 4)}...`);

      // 1. Analyze with AI
      const prompt = `
        Analiza el siguiente texto de una notificación bancaria o SMS y extrae la información financiera en formato JSON.
        Texto: "${text}"
        
        Devuelve estrictamente un JSON con:
        {
          "amount": número (positivo para ingreso, negativo para gasto),
          "detectedAccount": "BNF" | "Itaú" | "Ueno" | "Continental" | "Otro",
          "detectedCategory": "Salario" | "Supermercado" | "Transferencia" | "Ocio" | "Varios",
          "rawText": "el texto original"
        }
      `;

      const aiText = await getAIResponse(prompt, userProvidedKey);
      const parsed = JSON.parse(aiText.replace(/```json|```/g, '').trim());
      
      // 2. Find user by radarToken
      const usersRef = db.collection('users');
      const snapshot = await usersRef.where('radarToken', '==', token).limit(1).get();

      if (snapshot.empty) {
        return res.status(404).json({ error: "User not found for this token" });
      }

      const userDoc = snapshot.docs[0];
      const userData = userDoc.data();
      const userId = userDoc.id;

      // 3. Save to pending_transactions
      const pendingRef = db.collection('pending_transactions');
      await pendingRef.add({
        amount: parsed.amount,
        rawText: text,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
        date: new Date().toISOString(),
        ownerId: userId,
        status: 'pending',
        source: 'webhook'
      });
      
      res.json({ 
        status: "success", 
        data: parsed,
        message: "Información procesada y guardada en el Radar" 
      });
    } catch (error: any) {
      console.error("Webhook Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Webhook for Email Radar (Forwarded emails)
  app.post("/api/webhook/email", async (req, res) => {
    try {
      const { subject, body, from, token } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;

      if (!token || (!body && !subject)) {
        return res.status(400).json({ error: "Missing data or token" });
      }

      if (!apiKey) {
        return res.status(500).json({ error: "AI not configured" });
      }

      // Find user
      const usersRef = db.collection('users');
      const snapshot = await usersRef.where('radarToken', '==', token).limit(1).get();
      if (snapshot.empty) return res.status(404).json({ error: "Token inválido" });
      const userId = snapshot.docs[0].id;

      // Analyze with AI
      const prompt = `
        Analiza el siguiente correo bancario (Asunto: ${subject}, Cuerpo: ${body}) y extrae la información financiera.
        
        INSTRUCCIONES:
        - El correo puede ser una notificación de transferencia, compra o depósito.
        - Identifica el banco (BNF, Itaú, Ueno, Continental).
        - Estima la categoría basándote en el remitente o concepto.
        - Devuelve un JSON estrictamente con los campos: amount, detectedAccount, detectedCategory, rawText.
        
        Devuelve estrictamente un JSON con:
        {
          "amount": número (positivo para ingreso, negativo para gasto),
          "detectedAccount": "BNF" | "Itaú" | "Ueno" | "Continental" | "Otro",
          "detectedCategory": "Salario" | "Supermercado" | "Transferencia" | "Ocio" | "Varios",
          "rawText": "resumen breve del movimiento"
        }
      `;

      const aiText = await getAIResponse(prompt);
      const parsed = JSON.parse(aiText.replace(/```json|```/g, '').trim());
      
      await db.collection('pending_transactions').add({
        amount: parsed.amount,
        rawText: parsed.rawText,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
        date: new Date().toISOString(),
        ownerId: userId,
        status: 'pending',
        source: 'email'
      });

      res.json({ status: "success", message: "Email procesado por el Radar" });
    } catch (error: any) {
      console.error("Email Webhook Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
