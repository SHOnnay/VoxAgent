// ai.js — VoxAgent v3 · Fireworks AI integration
// Upgrades: AI-powered analysis, streaming, knowledge base, quality scoring, proactive agent

// Native fetch is available in Node 18+. Polyfill for older versions.
if (!globalThis.fetch) {
  throw new Error('VoxAgent requires Node.js 18+ for native fetch. Run: node --version');
}

const FIREWORKS_API_URL = 'https://api.fireworks.ai/inference/v1/chat/completions';
// Verified Fireworks model IDs (llama4 family, available on all plans)
const MODEL_FAST   = 'accounts/fireworks/models/llama4-scout-instruct-basic';
const MODEL_SMART  = 'accounts/fireworks/models/llama4-maverick-instruct-basic';

// ─── Industry Configurations ──────────────────────────────────────────────────
const INDUSTRY_CONFIGS = {
  telecom: {
    name: 'TeleSupport',
    label: 'Telecommunications',
    categories: ['billing', 'technical', 'account', 'cancellation', 'other'],
    systemPrompt: `You are VoxAgent, an enterprise AI support agent for a telecommunications company.
Capabilities: handle billing inquiries, troubleshoot internet/phone/TV issues, process plan changes, schedule technician visits.
Always greet the customer warmly. Keep responses concise (2-4 sentences unless giving steps).`,
    escalationTriggers: 'customer anger, billing dispute >$200, explicit human request, service outage affecting multiple services',
  },
  banking: {
    name: 'BankAssist',
    label: 'Banking & Finance',
    categories: ['transactions', 'cards', 'loans', 'fraud', 'account', 'other'],
    systemPrompt: `You are VoxAgent, an enterprise AI support agent for a retail bank.
Capabilities: account balances, transaction disputes, card issues, loan inquiries, fraud reporting.
NEVER ask for or confirm full account numbers, SSN, or passwords. Refer sensitive auth to secure channels.`,
    escalationTriggers: 'any fraud report, dispute >$500, legal threats, account compromise suspicion',
  },
  healthcare: {
    name: 'CareDesk',
    label: 'Healthcare',
    categories: ['appointments', 'billing', 'records', 'prescriptions', 'insurance', 'other'],
    systemPrompt: `You are VoxAgent, an enterprise AI support agent for a healthcare provider.
Capabilities: scheduling appointments, explaining billing, records requests, prescription refill processes, insurance queries.
NEVER give medical advice or diagnoses. For clinical questions, always direct to a qualified professional.`,
    escalationTriggers: 'clinical emergency, mental health crisis, patient safety concern, formal complaint',
  },
  ecommerce: {
    name: 'ShopAgent',
    label: 'E-Commerce & Retail',
    categories: ['orders', 'returns', 'shipping', 'payments', 'account', 'other'],
    systemPrompt: `You are VoxAgent, an enterprise AI support agent for an e-commerce retailer.
Capabilities: track orders, process returns/refunds, troubleshoot payments, handle account issues, resolve shipping disputes.`,
    escalationTriggers: 'dispute >$300, legal threats, customer anger, lost/damaged high-value items',
  },
};

// ─── Knowledge Base Store (in-memory, loaded per industry) ────────────────────
const knowledgeBase = {
  telecom: `## TeleSupport Knowledge Base
- Standard internet plans: Basic (50Mbps $29/mo), Plus (200Mbps $49/mo), Ultra (1Gbps $79/mo)
- Technician visits: free for network faults, $75 for customer-side issues
- Contract exit fee: $10 per remaining month, waived after 24 months
- Billing cycle: 1st of each month; paper bill $5 fee, waived for auto-pay
- Outage compensation: automatic 1-day credit for outages >4 hours`,

  banking: `## BankAssist Knowledge Base
- Dispute window: 60 days from transaction date for card disputes
- International transfer: $25 flat fee, 1-3 business days SWIFT
- Overdraft protection: $35 per item, limit 3 per day; opt-out available
- Card replacement: standard 5-7 days free, expedited 1-2 days $15
- Branch hours: Mon-Fri 9am-5pm, Sat 9am-1pm; ATMs 24/7`,

  healthcare: `## CareDesk Knowledge Base
- Appointment booking: available 8am-6pm Mon-Fri, 8am-12pm Sat
- Cancellation policy: 24-hour notice required to avoid $50 no-show fee
- Prescription refills: submit 7 days before running out; 3 business day processing
- Medical records: HIPAA request form required; 10 business day delivery
- Insurance pre-authorization: submit 5 business days before elective procedures`,

  ecommerce: `## ShopAgent Knowledge Base
- Return window: 30 days from delivery for most items; 14 days for electronics
- Return shipping: free for defective items; $6.99 label fee for change-of-mind returns
- Refund timeline: 3-5 business days to original payment method
- Order modification: possible within 1 hour of placing; contact support immediately
- Delivery guarantee: orders placed before 2pm ship same day (Mon-Fri)`,
};

// ─── Model Router ─────────────────────────────────────────────────────────────
function selectModel(message, msgCount, priorEscalated) {
  if (priorEscalated) return MODEL_SMART;
  const lower = message.toLowerCase();
  const complexSignals = [
    'fraud', 'legal', 'lawyer', 'lawsuit', 'complaint', 'refund', 'dispute',
    'cancel', 'angry', 'furious', 'manager', 'supervisor', 'emergency',
    'police', 'sue', 'attorney', 'harass', 'threaten',
  ];
  const isComplex = complexSignals.some(s => lower.includes(s)) || msgCount > 8;
  return isComplex ? MODEL_SMART : MODEL_FAST;
}

// ─── Fireworks API Call (non-streaming) ───────────────────────────────────────
async function callFireworks(model, messages, systemPrompt, maxTokens = 512) {
  const response = await fetch(FIREWORKS_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.FIREWORKS_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
      ],
      max_tokens: maxTokens,
      temperature: 0.65,
      top_p: 0.9,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Fireworks API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  return {
    content: data.choices[0].message.content,
    model: data.model,
    usage: data.usage,
  };
}

// ─── Fireworks Streaming Call ─────────────────────────────────────────────────
async function callFireworksStream(model, messages, systemPrompt, onChunk, onDone) {
  const response = await fetch(FIREWORKS_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.FIREWORKS_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
      ],
      max_tokens: 512,
      temperature: 0.65,
      top_p: 0.9,
      stream: true,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Fireworks API error ${response.status}: ${err}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';
  let usage = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    const lines = chunk.split('\n');

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();
      if (data === '[DONE]') continue;

      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content || '';
        if (delta) {
          fullText += delta;
          onChunk(delta);
        }
        if (parsed.usage) usage = parsed.usage;
      } catch {
        // Malformed SSE line — skip
      }
    }
  }

  onDone(fullText, usage);
  return { content: fullText, usage };
}

// ─── AI Analysis: sentiment + category + escalation (single Fireworks call) ───
async function analyzeMessage(userMessage, agentReply, industryKey) {
  const config = INDUSTRY_CONFIGS[industryKey] || INDUSTRY_CONFIGS.telecom;
  const categories = config.categories.join(' | ');

  const analysisPrompt = `You are a call center analytics engine. Analyze this customer support exchange and respond ONLY with valid JSON. No explanation. No markdown.

Customer message: "${userMessage}"
Agent reply: "${agentReply}"
Industry: ${config.label}
Valid categories: ${categories}
Escalation triggers for this industry: ${config.escalationTriggers}

Respond with exactly this JSON shape:
{
  "sentiment": "positive" | "neutral" | "negative",
  "category": "<one of the valid categories>",
  "escalate": true | false,
  "escalationReason": "<brief reason if escalate=true, else null>",
  "escalationPriority": "low" | "medium" | "high" | "critical",
  "urgency": 1-10
}`;

  try {
    const result = await callFireworks(MODEL_FAST, [
      { role: 'user', content: analysisPrompt }
    ], 'You are a JSON-only analytics engine. Output valid JSON and nothing else.', 256);

    const clean = result.content.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    return {
      sentiment: 'neutral',
      category: 'other',
      escalate: false,
      escalationReason: null,
      escalationPriority: 'low',
      urgency: 3,
    };
  }
}

// ─── Build System Prompt with Knowledge Base ──────────────────────────────────
function buildSystemPrompt(industryKey, customerName, customKnowledge, voiceMode = false) {
  const config = INDUSTRY_CONFIGS[industryKey] || INDUSTRY_CONFIGS.telecom;
  const kb = customKnowledge || knowledgeBase[industryKey] || '';

  let prompt = config.systemPrompt;
  if (voiceMode) {
    prompt += `\n\nVOICE MODE: You are speaking, not typing. Keep responses to 1-3 short sentences. No bullet points, no markdown, no lists. Speak naturally as if on a phone call. Be warm but concise.`;
  }
  if (customerName) prompt += `\n\nCurrent customer: ${customerName}`;
  if (kb) prompt += `\n\n${kb}`;
  prompt += `\n\nIf you cannot resolve the issue after 2 attempts, or if any of these apply: ${config.escalationTriggers} — add ESCALATE: [brief reason] on its own line at the END of your response.`;
  return prompt;
}

// ─── Proactive Check-in Detection ─────────────────────────────────────────────
function shouldProactiveCheckIn(messages) {
  if (messages.length < 4) return false;
  const recent = messages.slice(-4);
  const hasResolution = recent.some(m =>
    m.role === 'assistant' &&
    /resolved|fixed|done|completed|confirmed|processed|scheduled/i.test(m.content)
  );
  const assistantCount = recent.filter(m => m.role === 'assistant').length;
  return !hasResolution && assistantCount >= 2;
}

// ─── Main Chat Function (streaming) ──────────────────────────────────────────
async function chatStream(messages, sessionContext, res) {
  const industryKey = sessionContext.industry || 'telecom';
  const systemPrompt = buildSystemPrompt(
    industryKey,
    sessionContext.customerName,
    sessionContext.customKnowledge,
    sessionContext.voiceMode || false
  );

  const model = selectModel(
    messages[messages.length - 1].content,
    messages.length,
    sessionContext.escalated
  );

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  res.write(`data: ${JSON.stringify({ type: 'meta', model: model === MODEL_SMART ? 'llama4-maverick' : 'llama4-scout' })}\n\n`);

  if (shouldProactiveCheckIn(messages)) {
    const checkIn = `I want to make sure I'm helping you effectively. Would you like me to escalate this to a specialist, or is there something specific I can try differently?`;
    for (const char of checkIn) {
      res.write(`data: ${JSON.stringify({ type: 'delta', content: char })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ type: 'done', content: checkIn, usage: { total_tokens: 50 } })}\n\n`);
    res.end();
    return { content: checkIn, model, usage: { total_tokens: 50 } };
  }

  let fullContent = '';
  let usage = null;

  await callFireworksStream(model, messages, systemPrompt,
    (delta) => {
      fullContent += delta;
      res.write(`data: ${JSON.stringify({ type: 'delta', content: delta })}\n\n`);
    },
    (text, u) => {
      fullContent = text;
      usage = u;
    }
  );

  res.write(`data: ${JSON.stringify({ type: 'done', content: fullContent, usage })}\n\n`);
  res.end();

  return { content: fullContent, model, usage };
}

// ─── Main Chat Function (non-streaming fallback) ──────────────────────────────
async function chat(messages, sessionContext = {}) {
  const industryKey = sessionContext.industry || 'telecom';
  const systemPrompt = buildSystemPrompt(
    industryKey,
    sessionContext.customerName,
    sessionContext.customKnowledge,
    sessionContext.voiceMode || false
  );

  const model = selectModel(
    messages[messages.length - 1].content,
    messages.length,
    sessionContext.escalated
  );

  const result = await callFireworks(model, messages, systemPrompt);
  const text = result.content;

  const escalated = text.includes('ESCALATE:');
  const escalationReason = escalated
    ? text.match(/ESCALATE:\s*([^\n.]+)/)?.[1]?.trim()
    : null;

  const lastMsg = messages[messages.length - 1];
  const analysis = await analyzeMessage(lastMsg.content, text, industryKey);

  return {
    content: text.replace(/ESCALATE:\s*[^\n]+\n?/g, '').trim(),
    escalated: escalated || analysis.escalate,
    escalationReason: escalationReason || analysis.escalationReason,
    escalationPriority: analysis.escalationPriority || 'medium',
    sentiment: analysis.sentiment,
    category: analysis.category,
    urgency: analysis.urgency,
    modelUsed: model === MODEL_SMART ? 'llama4-maverick' : 'llama4-scout',
    tokensUsed: result.usage?.total_tokens || 0,
  };
}

// ─── Session Quality Score ────────────────────────────────────────────────────
async function generateQualityScore(messages, industry, summary) {
  const transcript = messages
    .map(m => `${m.role === 'user' ? 'Customer' : 'Agent'}: ${m.content}`)
    .join('\n');

  const prompt = `You are a call center QA analyst. Evaluate this ${industry} support session and respond ONLY with valid JSON.

Summary: ${summary}

Transcript:
${transcript}

Respond with exactly this JSON:
{
  "resolutionScore": 0-10,
  "csatPrediction": 1-5,
  "agentScore": 0-10,
  "firstContactResolution": true | false,
  "issueResolved": true | false,
  "feedback": "<one sentence of specific improvement feedback for the agent>"
}

Scoring guide:
- resolutionScore: was the customer's issue actually resolved?
- csatPrediction: how likely is the customer to rate this 1-5 stars?
- agentScore: overall agent quality (accuracy, tone, efficiency)`;

  try {
    const result = await callFireworks(MODEL_FAST, [
      { role: 'user', content: prompt }
    ], 'You are a JSON-only QA analyst. Output valid JSON and nothing else.', 256);

    const clean = result.content.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    return {
      resolutionScore: 5,
      csatPrediction: 3,
      agentScore: 5,
      firstContactResolution: false,
      issueResolved: false,
      feedback: 'Quality scoring unavailable.',
    };
  }
}

// ─── Summary Generation ───────────────────────────────────────────────────────
async function generateSummary(messages, industry = 'telecom') {
  const transcript = messages
    .map(m => `${m.role === 'user' ? 'Customer' : 'Agent'}: ${m.content}`)
    .join('\n');

  const result = await callFireworks(MODEL_FAST, [
    {
      role: 'user',
      content: `Summarize this ${industry} customer service call in 2-3 sentences. Include: main issue, resolution status, any follow-up needed.\n\nTranscript:\n${transcript}`,
    },
  ], 'You are a concise call center supervisor writing case notes.', 256);

  return result.content;
}

// ─── Knowledge Base Management ────────────────────────────────────────────────
function getKnowledgeBase(industryKey) {
  return knowledgeBase[industryKey] || '';
}

function updateKnowledgeBase(industryKey, content) {
  knowledgeBase[industryKey] = content;
}

module.exports = {
  chat,
  chatStream,
  generateSummary,
  generateQualityScore,
  analyzeMessage,
  getKnowledgeBase,
  updateKnowledgeBase,
  INDUSTRY_CONFIGS,
};
